import type { ModelFailure } from "./types";

export const messageOf = (problem: unknown) => (problem instanceof Error ? problem.message : String(problem));

/** Backend messages are English and internal; the UI says what happened and what to do next. */
export function humanError(problem: unknown): string {
  const message = messageOf(problem);
  if (message.includes("is not a folder")) return "所选路径不是文件夹，请选择一个文件夹。";
  if (message.includes("path is required")) return "请输入文件夹路径。";
  if (message.includes("no vault open")) return "尚未打开素材文件夹。";
  if (message.includes("not an image or video")) return "拖入的内容里没有图片或视频。";
  if (message.includes("download failed")) return "图片下载失败，可先存到本地再拖进来。";
  if (message.includes("undo failed") || message.includes("was not imported here"))
    return "撤回失败，文件可能已被移动或删除。";
  if (message.includes("is not a valid folder name")) return "文件夹名称不能为空，不能以“.”开头，也不能包含“/”或“:”。";
  if (message.includes("is taken")) return "端口已被其他程序占用，MCP 未能开启。";
  if (message.includes("clipboard")) return "没能写入剪贴板，请重试。";
  if (message.includes("already exists")) return "这里已有同名的文件夹或文件，换个名称试试。";
  if (message.includes("api key is malformed")) return "API key 格式不对，请从 AI Studio 完整拷贝。";
  if (message.includes("keychain")) return "没能把 API key 存入钥匙串，请重试。";
  return "操作未完成，请重试。";
}

/** What each Gemini failure means for the user, and what happens next. */
export const MODEL_FAILURE_TEXT: Record<ModelFailure, string> = {
  badKey: "Gemini 不接受这个 API key，请在设置中换一个。",
  region: "当前网络所在地区无法使用 Gemini API，换个网络后自动继续。",
  quota: "Gemini 免费额度暂时用完，稍后自动继续。",
  unreachable: "暂时连不上 Gemini，网络恢复后自动继续。",
  rejected: "Gemini 拒绝了这次请求，稍后自动重试。",
};
