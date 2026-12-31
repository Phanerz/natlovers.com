import {getComments, getFilesFor} from "@/lib/stockist/read";
import {CommentForm, PressButton, UploadButton} from "./forms";
import {Panel} from "./ui";

const when = (value: Date) => value.toLocaleString("en-GB", {timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"});

// What was said about this record, oldest first.
export async function Notes({subject, id}: {subject: "product" | "delivery" | "bill"; id: string}) {
  const notes = await getComments(subject, id);
  return (
    <div className="print:hidden">
      <Panel title="Notes">
        {notes.length ? (
          <ul>
            {notes.map((note) => (
              <li key={note.id} className="border-t border-[#e7ddc6] py-3 first:border-t-0 first:pt-0">
                <p className="whitespace-pre-line break-words text-sm text-forest-900">{note.body}</p>
                <p className="mt-1 text-xs text-forest-500">{note.authorEmail}, {when(note.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : null}
        <CommentForm subject={subject} subjectId={id} />
      </Panel>
    </div>
  );
}

export async function Attached({kind, id, stockistId}: {kind: "delivery" | "bill"; id: string; stockistId: string}) {
  const files = await getFilesFor(kind, id);
  return (
    <div className="print:hidden">
      <Panel title="Documents" action={<UploadButton link={{stockistId, [kind === "bill" ? "billId" : "deliveryId"]: id}} />}>
        {files.length ? (
          <ul>
            {files.map((file) => (
              <li key={file.id} className="flex items-center justify-between gap-3 border-t border-[#e7ddc6] py-2.5 text-sm first:border-t-0">
                <a href={`/api/admin/stockist/files/${file.id}`} target="_blank" rel="noopener" className="min-w-0 break-words font-medium text-forest-900 underline decoration-[#d4c5ab] underline-offset-4">{file.fileName}</a>
                <PressButton tone="danger" press={{do: "delete-file", id: file.id, name: file.fileName}}>Delete</PressButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-forest-600">A signed delivery note, a receipt or a transfer slip can be kept here.</p>
        )}
      </Panel>
    </div>
  );
}
