import { useQuery } from '@tanstack/react-query';
import { resolveCareerFromApi, type ResolveCareerApiResponse } from '../services/ai/aiClient';

export function useDynamicCareer(
  query: string,
  options?: { uri?: string; title?: string; enabled?: boolean }
) {
  const cleanQuery = query.trim();
  const uri = options?.uri?.trim() || undefined;
  const title = options?.title?.trim() || undefined;

  return useQuery<ResolveCareerApiResponse>({
    queryKey: ['dynamic-career', cleanQuery.toLowerCase(), uri || '', title || ''],
    queryFn: () => resolveCareerFromApi(cleanQuery, { uri, title }),
    enabled: (options?.enabled ?? true) && Boolean(cleanQuery || uri),
    staleTime: 1000 * 60 * 15,
    retry: false,
  });
}
