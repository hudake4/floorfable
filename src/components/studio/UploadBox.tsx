import Link from "next/link";
import { useRef } from "react";
import type { ReactNode } from "react";

import { ProgressNote } from "./ProgressNote.tsx";
import type { Progress } from "./use-latest-job.ts";

type UploadBoxProps = {
  isSignedIn: boolean;
  progress: Progress | null;
  problem: string | null;
  onFile: (file: File) => void;
  onCancel: () => void;
};

export function UploadBox({ isSignedIn, progress, problem, onFile, onCancel }: UploadBoxProps): ReactNode {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="upload">
      {progress ? (
        <ProgressNote key={progress.task} progress={progress} onCancel={onCancel} />
      ) : (
        <UploadPrompt isSignedIn={isSignedIn} onChoose={() => picker.current?.click()} />
      )}
      <input
        ref={picker}
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
        aria-label="Floor plan file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            onFile(file);
          }
        }}
      />
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function UploadPrompt({ isSignedIn, onChoose }: { isSignedIn: boolean; onChoose: () => void }): ReactNode {
  if (!isSignedIn) {
    return (
      <>
        <div className="visitor-actions">
          <Link href="/login">Sign in to upload a floor plan</Link>
        </div>
        <p>The sample apartment is open to everyone. Reading your own floor plan needs an account.</p>
      </>
    );
  }
  return (
    <>
      <button type="button" className="primary" onClick={onChoose}>
        Upload a floor plan
      </button>
      <p>PDF up to 50 MB, or JPG, PNG, WebP or GIF up to 20 MB. Pictures of the pages are sent to Claude to be read.</p>
    </>
  );
}
