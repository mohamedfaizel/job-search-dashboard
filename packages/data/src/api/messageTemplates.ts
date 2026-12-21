import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DraftId } from '../text/recruiterDrafts';
import { graphqlClient } from './client';

/** One of your message templates, as saved. */
export interface MessageTemplate {
  kind: DraftId;
  /** "en" or "de". */
  language: string;
  body: string;
}

const FIELDS = 'kind language body';
export const MESSAGE_TEMPLATES = /* GraphQL */ `
  query MessageTemplates {
    messageTemplates { ${FIELDS} }
  }
`;
export const SAVE_MESSAGE_TEMPLATE = /* GraphQL */ `
  mutation SaveMessageTemplate($input: MessageTemplateInput!) {
    saveMessageTemplate(input: $input) { ${FIELDS} }
  }
`;

export const messageTemplatesKey = ['messageTemplates'] as const;

/** Your saved message templates (an empty list = the app's own wording everywhere). */
export function useMessageTemplates() {
  return useQuery({
    queryKey: messageTemplatesKey,
    queryFn: async () =>
      (await graphqlClient.request<{ messageTemplates: MessageTemplate[] }>(MESSAGE_TEMPLATES))
        .messageTemplates,
  });
}

/** Saves one template; an empty text goes back to the app's own wording. */
export function useSaveMessageTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: MessageTemplate) =>
      (
        await graphqlClient.request<{ saveMessageTemplate: MessageTemplate[] }>(
          SAVE_MESSAGE_TEMPLATE,
          { input },
        )
      ).saveMessageTemplate,
    onSuccess: (list) => {
      queryClient.setQueryData(messageTemplatesKey, list);
    },
  });
}
