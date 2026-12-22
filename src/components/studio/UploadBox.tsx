import { useRef } from "react";
import type { ReactNode } from "react";

import { ProgressNote } from "./ProgressNote.tsx";
import type { Progress } from "./use-latest-job.ts";

type UploadBoxProps = {
  progress: Progress | null;
  problem: string | null;
  onFile: (file: File) => void;
  onCancel: () => void;
};

export function UploadBox({ progress, problem, onFile, onCancel }: UploadBoxProps): ReactNode {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="upload">
      {progress ? (
        <ProgressNote key={progress.task} progress={progress} onCancel={onCancel} />
      ) : (
        <>
          <button type="button" className="primary" onClick={() => picker.current?.click()}>
            Upload a floor plan
          </button>
          <p>
            PDF up to 50 MB, or JPG, PNG, WebP or GIF up to 20 MB. Pictures of the pages are sent to Claude to be read.
          </p>
        </>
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
