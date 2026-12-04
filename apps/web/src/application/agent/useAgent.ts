import { useMutation, useQueryClient } from "@tanstack/react-query";
import { sendToAgent } from "../../infrastructure/api/agentApi";

export function useAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (message: string) => await sendToAgent(message),
    // A tool changed data (any feature): fetch every list again
    onSuccess: async (result) => {
      if (result.steps.some((step) => step.changedData)) {
        await queryClient.invalidateQueries();
      }
    },
  });
}
