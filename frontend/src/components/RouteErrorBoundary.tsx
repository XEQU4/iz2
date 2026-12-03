import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ExclamationTriangleIcon, ReloadIcon } from "@radix-ui/react-icons";
import { translate as t, useI18n } from "../i18n";

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|error loading dynamically imported module/i.test(
    message,
  );
}

function reloadPage() {
  window.location.reload();
}

function RouteFailure({
  chunk,
  onReset,
}: {
  chunk: boolean;
  onReset: () => void;
}) {
  useI18n();
  return (
    <div className="page-state page-state-error" role="alert">
      <span className="state-icon">
        <ExclamationTriangleIcon aria-hidden="true" />
      </span>
      <h3 className="state-title">
        {chunk
          ? t("This page could not be downloaded")
          : t("This page could not be displayed")}
      </h3>
      <p className="state-copy">
        {chunk
          ? t(
              "Check your connection. If the application was just updated, reload to get the current version.",
            )
          : t("Reload the page or return to the overview.")}
      </p>
      <div className="state-actions">
        <button
          className="button button-secondary"
          type="button"
          onClick={reloadPage}
        >
          <ReloadIcon aria-hidden="true" /> {t("Reload page")}
        </button>
        <Link className="button" to="/" onClick={onReset}>
          {t("Back to overview")}
        </Link>
      </div>
    </div>
  );
}

type Props = { children: ReactNode; resetKey?: string };
type State = { error: unknown };

/**
 * Keeps the workspace shell usable when a lazy route chunk or page render fails
 * (AUD-022). The boundary resets when the route changes. Reload is offered,
 * never automatic, so an offline client cannot enter a reload loop.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Route rendering failed", error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <RouteFailure
          chunk={isChunkLoadError(this.state.error)}
          onReset={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}
