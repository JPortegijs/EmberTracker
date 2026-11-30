import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight, RotateCcw, TriangleAlert } from "lucide-react";
import { OVERVIEW_PATH } from "../routes";

type Props = { children: ReactNode; /** Clears the error when it changes, e.g. on navigation. */ resetKey: string };

/** Shows an error panel instead of a blank window when a page fails to render. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <section className="panel empty-state">
        <div className="empty-state__icon">
          <TriangleAlert size={34} />
        </div>
        <span className="eyebrow">SOMETHING WENT WRONG</span>
        <h2 className="empty-state__title">This page couldn't be shown</h2>
        <p className="empty-state__text">
          Your saves are untouched. Try again, or go back to the overview. If it keeps happening, please report it with
          the message below.
        </p>
        <code className="error-boundary__message">{error.message || String(error)}</code>
        <div className="error-boundary__actions">
          <button className="button button--text" onClick={() => this.setState({ error: null })}>
            <RotateCcw size={14} /> Try again
          </button>
          <Link className="button button--text" to={OVERVIEW_PATH}>
            Back to the overview <ChevronRight size={15} />
          </Link>
        </div>
      </section>
    );
  }
}
