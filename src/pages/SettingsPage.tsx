import type { ReactNode } from "react";
import { Archive, type LucideIcon } from "lucide-react";
import { SaveFilesSection } from "../components/SaveFilesSection";

type SettingsSection = { id: string; title: string; about: string; icon: LucideIcon; content: () => ReactNode };

/** Add new settings as another section here; the index lists them in this order. */
const SECTIONS: SettingsSection[] = [
  {
    id: "save-files",
    title: "Save files",
    icon: Archive,
    content: () => <SaveFilesSection />,
    about: "Where EmberTracker looks for your saves, and which character and world it reads.",
  },
];

export function SettingsPage() {
  return (
    <div className="settings">
      <nav className="panel settings__index">
        <div className="eyebrow">Settings</div>
        {SECTIONS.map(s => (
          <a key={s.id} className="settings__index-item" href={`#${s.id}`}>
            <s.icon size={17} className="settings__index-icon" />
            {s.title}
          </a>
        ))}
      </nav>
      <div className="settings__sections">
        {SECTIONS.map(s => (
          <section key={s.id} id={s.id} className="settings__section">
            <div className="settings__section-head">
              <h2 className="settings__section-title">{s.title}</h2>
              <p className="copy copy--fine">{s.about}</p>
            </div>
            {s.content()}
          </section>
        ))}
      </div>
    </div>
  );
}
