//! Keeps the catalogue and item icons in step with the installed game: on start and every so often,
//! compares the game's Steam build with the stored data and rebuilds it in the background when
//! they differ, waiting while Enshrouded is running.

use std::{
    path::PathBuf,
    sync::{Arc, Condvar, Mutex, PoisonError},
    thread,
    time::Duration,
};

use ember_gamedata::{Detail, Step, Stored};
use serde::Serialize;

use crate::lock;

const WHILE_GAME_RUNS: Duration = Duration::from_secs(20);
const BETWEEN_CHECKS: Duration = Duration::from_secs(10 * 60);
const AFTER_FAILURE: Duration = Duration::from_secs(60 * 60);

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum State {
    Checking,
    NoGame,
    WaitingForGame,
    Working { step: Step },
    Ready,
    Failed { message: String },
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    #[serde(flatten)]
    state: State,
    /// Where the item icons are; none until the game data has been extracted once.
    icon_dir: Option<String>,
    /// The Steam build the catalogue in use was extracted from.
    catalog_build: String,
    /// Goes up whenever a new catalogue is installed, so the interface knows to re-analyse.
    generation: u32,
    /// Whether [`GameData::terrain`] has a height map to give.
    has_terrain: bool,
    #[serde(skip)]
    terrain: Option<PathBuf>,
    /// The map's detail height tiles per side, for [`GameData::detail_tile`]; 0 without them.
    detail_tiles: usize,
    #[serde(skip)]
    detail: Option<Detail>,
}

pub struct GameData {
    data_dir: PathBuf,
    status: Mutex<Status>,
    wake: (Mutex<bool>, Condvar),
}

impl GameData {
    /// Installs the stored catalogue, if any, so the first analysis already uses it.
    pub fn load(data_dir: PathBuf) -> Arc<Self> {
        let stored = ember_gamedata::stored(&data_dir);
        let mut status = Status {
            state: State::Checking,
            icon_dir: None,
            catalog_build: ember_save::catalog::catalog().game_build.clone(),
            generation: 0,
            has_terrain: false,
            terrain: None,
            detail_tiles: 0,
            detail: None,
        };
        if let Some(s) = stored {
            Self::install(s)(&mut status);
        }
        Arc::new(GameData { data_dir, status: Mutex::new(status), wake: (Mutex::new(false), Condvar::new()) })
    }

    /// Makes the stored catalogue the one analyses use, and returns how to record it in the status. Reads the height
    /// map, so call it without holding the status lock.
    fn install(stored: Stored) -> impl FnOnce(&mut Status) {
        let heights = stored.terrain.as_deref().and_then(|p| std::fs::read(p).ok()).unwrap_or_default();
        let icon_dir = stored.icons.display().to_string();
        let catalog_build = stored.catalog.game_build.clone();
        let (terrain, detail) = (stored.terrain, stored.detail);
        ember_save::catalog::install(stored.catalog.with_terrain(&heights));
        move |status| {
            status.icon_dir = Some(icon_dir);
            status.catalog_build = catalog_build;
            status.has_terrain = terrain.is_some();
            status.terrain = terrain;
            status.detail_tiles = detail.as_ref().map_or(0, |d| d.tiles);
            status.detail = detail;
        }
    }

    pub fn status(&self) -> Status {
        lock(&self.status).clone()
    }

    /// The raw height map of the installed game data, if it has one.
    pub fn terrain(&self) -> Option<Vec<u8>> {
        let path = lock(&self.status).terrain.clone()?;
        std::fs::read(path).ok()
    }

    /// The raw BC4 bytes of a detail height tile of the installed game data, if it has them.
    pub fn detail_tile(&self, x: usize, y: usize) -> Option<Vec<u8>> {
        let path = lock(&self.status).detail.as_ref()?.tile(x, y)?;
        std::fs::read(path).ok()
    }

    fn set(&self, state: State) {
        lock(&self.status).state = state;
    }

    /// Ends the current wait, e.g. when the player asks to try again. Leaves the failure right away, so
    /// the interface sees the new attempt start instead of the old failure.
    pub fn retry(&self) {
        {
            let mut status = lock(&self.status);
            if matches!(status.state, State::Failed { .. }) {
                status.state = State::Checking;
            }
        }
        *lock(&self.wake.0) = true;
        self.wake.1.notify_all();
    }

    fn wait(&self, duration: Duration) {
        let guard = lock(&self.wake.0);
        let (mut woken, _) = self.wake.1.wait_timeout_while(guard, duration, |woken| !*woken).unwrap_or_else(PoisonError::into_inner);
        *woken = false;
    }

    pub fn start(self: &Arc<Self>) {
        let this = Arc::clone(self);
        thread::spawn(move || loop {
            let pause = this.check();
            this.wait(pause);
        });
    }

    /// One round: refreshes if needed and says how long to wait before the next.
    fn check(&self) -> Duration {
        let Some(game) = ember_gamedata::find_game() else {
            self.set(State::NoGame);
            return BETWEEN_CHECKS;
        };
        let stored = ember_gamedata::stored(&self.data_dir);
        if !ember_gamedata::needs_refresh(stored.as_ref(), &game) {
            self.set(State::Ready);
            return BETWEEN_CHECKS;
        }
        if ember_gamedata::game_running() {
            self.set(State::WaitingForGame);
            return WHILE_GAME_RUNS;
        }
        match ember_gamedata::refresh(&game, &self.data_dir, &|step| self.set(State::Working { step })) {
            Ok(refreshed) => {
                let record = Self::install(refreshed.stored);
                let mut status = lock(&self.status);
                record(&mut status);
                status.generation += 1;
                status.state = State::Ready;
                BETWEEN_CHECKS
            }
            Err(_) if ember_gamedata::game_running() => {
                self.set(State::WaitingForGame);
                WHILE_GAME_RUNS
            }
            Err(message) => {
                eprintln!("Game data refresh failed: {message}");
                self.set(State::Failed { message });
                AFTER_FAILURE
            }
        }
    }
}
