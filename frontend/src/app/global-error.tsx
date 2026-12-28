"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f4ec", color: "#202721", fontFamily: "system-ui, sans-serif", padding: "1.5rem" }}>
        <main style={{ maxWidth: "28rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.6rem", margin: "0 0 0.5rem" }}>We couldn’t open Dhaba Express</h1>
          <p style={{ color: "#59645b", margin: "0 0 1.25rem" }}>A temporary problem interrupted the app. Please try again.</p>
          <button type="button" onClick={reset} style={{ minHeight: "2.75rem", padding: "0.55rem 1.2rem", borderRadius: "0.8rem", border: "1px solid #174334", background: "#174334", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
