// @vitest-environment jsdom
import { fireEvent, render, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeBannerImage } from "./home-banner-image";

afterEach(cleanup);
describe("selected home banner", () => {
  it("mounts only the chosen artwork before its load and reports readiness only after load", () => {
    const ready = vi.fn();
    const { container, rerender } = render(
      <HomeBannerImage source="/first.webp" title="First" id="1" onReady={ready} />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(ready).not.toHaveBeenCalled();
    const first = container.querySelector("img");
    if (!first) throw new Error("Missing first image");
    fireEvent.load(first);
    expect(ready).toHaveBeenCalledWith("1");
    rerender(<HomeBannerImage source="/next.webp" title="Next" id="2" onReady={ready} />);
    expect(container.querySelectorAll('img[src="/next.webp"]')).toHaveLength(1);
    expect(container.querySelectorAll("img")).toHaveLength(2);
    expect(ready).not.toHaveBeenCalledWith("2");
  });
});
