"use client";

import { useActionState, useState } from "react";
import { saveNotice } from "./actions";

export default function NoticeEditor({ message, revision }: { message: string; revision: number }) {
  const [draft, setDraft] = useState(message);
  const [status, action, pending] = useActionState(saveNotice, "");
  return (
    <form action={action} className="admin-editor">
      <input type="hidden" name="revision" value={revision} />
      <label htmlFor="admin-message">Message to shop teams</label>
      <textarea className="inp" id="admin-message" name="message" value={draft}
        maxLength={280} rows={4} onChange={e => setDraft(e.target.value)} />
      <small>{draft.length} / 280</small>
      <div className="admin-actions">
        <button className="btn btn-primary" name="intent" value="publish" disabled={pending || !draft.trim()}>Publish notice</button>
        {message && <button className="btn" name="intent" value="clear" disabled={pending}>Clear live notice</button>}
      </div>
      <p role="status">{status}</p>
    </form>
  );
}
