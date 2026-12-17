import { useSearchParams } from "react-router";
import { TaskPanel } from "./TaskPanel";
import { DealPanel } from "./DealPanel";
import { PostPanel } from "./PostPanel";

/** Side panels driven by the URL (?task=, ?deal=, ?post=), so every item has a shareable link. */
export function EntityPanels() {
  const [params, setParams] = useSearchParams();
  const close = (key: string) => () => {
    const next = new URLSearchParams(params);
    next.delete(key);
    setParams(next);
  };
  return (
    <>
      <TaskPanel id={params.get("task")} onClose={close("task")} />
      <DealPanel id={params.get("deal")} onClose={close("deal")} />
      <PostPanel id={params.get("post")} onClose={close("post")} />
    </>
  );
}
