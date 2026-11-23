import flow from "./mmt-management-flow.md?raw";

function inline(text: string) {
  return text.split("**").map((part, index) => index % 2 ? <strong key={index}>{part}</strong> : part);
}

export function ManagementFlow() {
  const [title, ...blocks] = flow.trim().split(/\n\n+/);
  return <details id="yonetim-akisi" className="mmt-panel mt-5">
    <summary className="cursor-pointer font-semibold">{title.replace(/^# /, "")}</summary>
    <div className="mt-3 grid gap-3 text-sm">
      {blocks.map(block => block.startsWith("## ") ? <h3 key={block}>{block.slice(3)}</h3>
        : block.startsWith("- ") ? <ul key={block} className="grid list-disc gap-2 pl-5">
          {block.split("\n").map(line => <li key={line}>{inline(line.slice(2))}</li>)}
        </ul> : <p key={block}>{inline(block)}</p>)}
    </div>
  </details>;
}
