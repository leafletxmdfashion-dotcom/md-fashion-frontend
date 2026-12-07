"use client";

import { useArticleOptions } from "@/features/production/hooks/use-production";
import { nameKey } from "@/features/production/lib/form-model";

import { useStockItem } from "./godown.api";

/**
 * The saved item a typed name means (matched as the server matches it: ignoring case, spacing and
 * punctuation) and its godown stock. No article = a new item will be added.
 */
export function useItemByName(name: string) {
  const articles = useArticleOptions();
  const key = nameKey(name);
  const article = key ? articles.data?.find((item) => nameKey(item.name) === key) : undefined;
  const stock = useStockItem(article?.id);

  return { article, stock: stock.data ?? null };
}

/** The item's sizes as already spelled in the godown, then the usual ones not among them. */
export function sizeSuggestions(known: readonly string[], usual: readonly string[]): string[] {
  const seen = new Set(known.map((size) => size.toLowerCase()));

  return [...known, ...usual.filter((size) => !seen.has(size.toLowerCase()))];
}

/**
 * Under an item row: whether it joins an existing item, and for a size, the godown stock before and
 * after these pieces ("in godown 40 → 90"). Matches sizes the way the server does ("m" is "M").
 */
export function ItemRowHint({ name, size, adding }: { name: string; size: string; adding: number }) {
  const { article, stock } = useItemByName(name);

  if (!name.trim()) return null;

  if (!article) return <p className="mt-0.5 text-xs text-muted-foreground">New item: added when saved.</p>;

  const match = stock?.sizes.find((row) => row.size.toLowerCase() === size.trim().toLowerCase());
  const had = match?.balance ?? 0;

  return (
    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
      Adds to {article.name}
      {size.trim() ? (
        <>
          {" "}
          {match?.size ?? size.trim()}: in godown {had.toLocaleString("en-IN")}
          {adding > 0 ? (
            <>
              {" "}
              → <span className="font-medium text-foreground">{(had + adding).toLocaleString("en-IN")}</span>
            </>
          ) : null}
        </>
      ) : stock ? (
        ` · ${stock.balance.toLocaleString("en-IN")} in godown`
      ) : null}
    </p>
  );
}
