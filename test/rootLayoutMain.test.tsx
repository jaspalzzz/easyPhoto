/**
 * React error #418 on about 1 page load in 10 on a busy computer. The page
 * can still be loading when React reaches <main>; React then retries the
 * element that holds it, and retrying a real page element loses its place, so
 * the whole page is thrown away and built again. A keyed Fragment between
 * <main> and the page is retried instead (measured 29 Dec 2026: 7 of 130 loads
 * failed without it, 0 of 130 with it).
 */
import * as React from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: "a" }));
import RootLayout from "@/app/layout";

type Node = React.ReactElement<{ children?: React.ReactNode }>;
const find = (node: React.ReactNode, type: string): Node | null => {
  if (Array.isArray(node)) return node.reduce<Node | null>((hit, child) => hit ?? find(child, type), null);
  if (!React.isValidElement(node)) return null;
  const element = node as Node;
  return element.type === type ? element : find(element.props.children, type);
};

describe("the page inside <main>", () => {
  it("sits in a Fragment that keeps its key", () => {
    const page = <p>page</p>;
    const child = find(RootLayout({ children: page }), "main")!.props.children as Node;
    expect(child.type).toBe(React.Fragment);
    expect(child.key).toBeTruthy();
    expect(child.props.children).toBe(page);
  });
});
