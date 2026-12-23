"use client";

/** The last resort, when even the main layout fails. Styled inline because nothing else has loaded. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-GB">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#f4f6f9", color: "#0d213d", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ textAlign: "center", padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 24 }}>BoshUp! didn&apos;t load</h1>
          <p>Something went wrong on our side and we&apos;ve been told. Try again in a moment.</p>
          <button onClick={() => retry()} style={{ background: "#ffd43b", color: "#0d213d", border: 0, borderRadius: 999, padding: "12px 24px", fontWeight: 700, fontSize: 16 }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
