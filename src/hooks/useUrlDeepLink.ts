import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

interface UseUrlDeepLinkOptions {
  currentSearch: string;
  onSearchParam: (search: string) => void;
  onOpenId?: (id: string) => Promise<void> | void;
}

/**
 * Synchronizes URL `?search=` and `?open=` query parameters with list/detail page state
 * and cleans `?open=` from the URL once handled.
 */
export function useUrlDeepLink({
  currentSearch,
  onSearchParam,
  onOpenId,
}: UseUrlDeepLinkOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const callbacksRef = useRef({ currentSearch, onSearchParam, onOpenId });
  callbacksRef.current = { currentSearch, onSearchParam, onOpenId };

  useEffect(() => {
    const paramSearch = searchParams.get('search');
    const openId = searchParams.get('open');
    const { currentSearch: searchVal, onSearchParam: applySearch, onOpenId: handleOpen } =
      callbacksRef.current;

    if (paramSearch !== null && paramSearch !== searchVal) {
      applySearch(paramSearch);
    }

    if (openId && handleOpen) {
      Promise.resolve(handleOpen(openId))
        .catch(() => {})
        .finally(() => {
          const next = new URLSearchParams(searchParams);
          next.delete('open');
          setSearchParams(next, { replace: true });
        });
    }
  }, [searchParams, setSearchParams]);
}
