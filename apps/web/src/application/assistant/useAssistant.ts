import { useMutation, useQueryClient } from "@tanstack/react-query";
import { askAssistant } from "../../infrastructure/api/assistantApi";

export function useAskAssistant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (question: string) => await askAssistant(question),
    // It may have saved a note: fetch the list again
    onSuccess: async (result) => {
      if (result.steps.some((step) => step.tool === "createNote")) {
        await queryClient.invalidateQueries({ queryKey: ["notes"] });
      }
    },
  });
}
