import * as React from "react";
import { AdSlot } from "@/components/site/AdSlot";
import { articleAdAnchors } from "@/lib/articleAds";

/**
 * The post's prose with the in-article ad slots placed between its sections
 * (lib/articleAds.ts); every middle ad uses the Article-Mid unit. A post written as one fragment is read through it. With
 * ads off, AdSlot renders nothing and the prose is unchanged.
 */
export function ArticleWithAds({ children }: { children: React.ReactNode }) {
  let nodes = React.Children.toArray(children);
  const only = nodes[0];
  if (nodes.length === 1 && React.isValidElement<{ children?: React.ReactNode }>(only) && only.type === React.Fragment) {
    nodes = React.Children.toArray(only.props.children);
  }
  const h2Positions = nodes.flatMap((node, i) => (React.isValidElement(node) && node.type === "h2" ? [i] : []));
  const { top, mids } = articleAdAnchors(h2Positions);
  if (top === null) return <>{children}</>;

  return (
    <>
      {nodes.map((node, i) => (
        <React.Fragment key={i}>
          {i === top && <AdSlot placement="article-top" />}
          {mids.includes(i) && <AdSlot placement="article-mid" />}
          {node}
        </React.Fragment>
      ))}
    </>
  );
}
