export type PilotAgentId = "chatgpt" | "gemini" | "meta_ai" | "welattr";
export type PilotAgentStatus = "user_selected_provider" | "not_integrated" | "rule_based_draft_only";

export const PILOT_AGENT_REGISTRY: Readonly<Record<PilotAgentId, {
  id: PilotAgentId;
  label: string;
  status: PilotAgentStatus;
  canApprove: false;
  canSendExternal: false;
}>> = Object.freeze({
  chatgpt: Object.freeze({
    id: "chatgpt", label: "ChatGPT", status: "user_selected_provider",
    canApprove: false, canSendExternal: false,
  }),
  gemini: Object.freeze({
    id: "gemini", label: "Gemini", status: "user_selected_provider",
    canApprove: false, canSendExternal: false,
  }),
  meta_ai: Object.freeze({
    id: "meta_ai", label: "Meta AI", status: "not_integrated",
    canApprove: false, canSendExternal: false,
  }),
  welattr: Object.freeze({
    id: "welattr", label: "WelatTR", status: "rule_based_draft_only",
    canApprove: false, canSendExternal: false,
  }),
});

export function getPilotAgent(id: PilotAgentId) {
  return PILOT_AGENT_REGISTRY[id];
}
