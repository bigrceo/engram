import { A, useVault } from "../ui";

export function Install() {
  const v = useVault();
  return (
    <main className="wrap page">
      <p className="kicker">Chrome extension</p>
      <h1 className="display">Keep chatting. <em>It remembers.</em></h1>
      <p className="lead" style={{ marginBottom: 44 }}>The extension works inside chatgpt.com, claude.ai and gemini.google.com. On a new chat it adds a short “about me” to your first message. When you say something worth keeping, it goes in your notebook. A small Unforget button sits next to the send button if you want to add or skip it by hand.</p>
      <div className="grid-nb">
        <div className="panel">
          <h3 className="display" style={{ marginBottom: 14 }}>Install in one minute</h3>
          <ol className="steps" style={{ fontSize: 16.5, color: "var(--ink)" }}>
            <li><a className="link" href="/unforget-extension.zip" download>Download the extension</a> and unzip it.</li>
            <li>Open <b>chrome://extensions</b> and switch on <b>Developer mode</b> (top right).</li>
            <li>Click <b>Load unpacked</b> and pick the unzipped folder.</li>
            <li>Come back to <A to="/notebook" className="link">your notebook</A> and click <b>Connect the extension</b>.</li>
          </ol>
          <a className="btn red" href="/unforget-extension.zip" download style={{ marginTop: 10 }}>Download for Chrome</a>
          <p className="small muted" style={{ marginTop: 14 }}>Works in Chrome, Brave, Arc and Edge. You load it yourself, so you can read every line first: it's the same code as the open-source repo.</p>
        </div>
        <div>
          <h3 className="display" style={{ marginBottom: 12 }}>What it can see</h3>
          <ul className="facts">
            <li>Only the three chat sites, nothing else you browse.</li>
            <li>Your own messages, to spot facts about you.</li>
            <li>Your notebook, decrypted on your computer with your key.</li>
          </ul>
          <p className="muted">It never sends your chats anywhere. Only new facts, encrypted, go to your notebook. {v.key ? "" : "You'll need a notebook first: it takes one click."}</p>
          {!v.key ? <A to="/notebook" className="btn">Create my notebook</A> : null}
        </div>
      </div>
    </main>
  );
}
