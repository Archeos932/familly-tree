import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Filet de sécurité : une erreur de rendu non rattrapée ailleurs (ex. un
 * plantage ponctuel pendant un déplacement rapide dans le canevas) ne doit
 * jamais réduire toute l'application à une page blanche obligeant à tout
 * recharger — React démonte l'arbre entier au moindre throw non capturé.
 * "Continuer" retente juste un nouveau rendu (l'état de l'arbre en mémoire
 * n'est pas perdu, contrairement à un rechargement complet de la page). */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erreur de rendu rattrapée par ErrorBoundary :", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            position: "fixed",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            padding: 24,
            textAlign: "center",
            background: "var(--bg, #f5f5f3)",
            color: "var(--text, #1c1c1a)",
          }}
        >
          <div style={{ fontSize: 32 }}>⚠️</div>
          <h2 style={{ margin: 0 }}>Un problème d'affichage est survenu</h2>
          <p style={{ maxWidth: 420, color: "var(--text-muted, #6b6b64)", fontSize: 14 }}>
            Rien n'a été perdu — vos données sont toujours en mémoire (et sauvegardées automatiquement). Vous pouvez
            simplement continuer.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>
              Continuer
            </button>
            <button className="btn" onClick={() => window.location.reload()}>
              Recharger la page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
