import { Component, type ReactNode } from 'react';

type State = { error: Error | null };

/** Shows the error on screen instead of a blank white page, so it can be read and fixed. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div style={{ padding: '2rem', color: '#e8edf2', background: '#0a0c10', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
        <h2>Something went wrong on this page</h2>
        <p>Copy the text below and send it to Claude.</p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#161a21', padding: '1rem', borderRadius: 8 }}>
          {error.name}: {error.message}
          {'\n\n'}
          {error.stack}
        </pre>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.clear();
            } catch {
              /* ignore */
            }
            location.reload();
          }}
        >
          Clear saved settings and reload
        </button>
      </div>
    );
  }
}
