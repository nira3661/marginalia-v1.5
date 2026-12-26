import { describe, expect, it, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { TagFilterButton } from "@/components/reader/TagFilterButton";

const SAMPLE_TAGS = [
  { tag: "poetry", count: 2 },
  { tag: "kindness", count: 5 },
  { tag: "karma", count: 1 },
  { tag: "autumn", count: 5 },
  { tag: "rain", count: 3 },
];

describe("TagFilterButton", () => {
  it("lists tags from highest to lowest count with alphabetical tie-breaking", () => {
    const { getByRole, getByLabelText } = render(
      <TagFilterButton
        tagCounts={SAMPLE_TAGS}
        selectedTags={[]}
        onToggleTag={vi.fn()}
        onClearTags={vi.fn()}
      />,
    );

    fireEvent.click(getByRole("button", { name: "Filter by tags" }));
    const group = getByLabelText("Available tags");
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent?.replace(/\d+/g, "").trim())).toEqual([
      "autumn",
      "kindness",
      "rain",
      "poetry",
      "karma",
    ]);
  });

  it("filters tags by starting letters (prefix match) while keeping count order", () => {
    const { getByRole, getByLabelText } = render(
      <TagFilterButton
        tagCounts={SAMPLE_TAGS}
        selectedTags={[]}
        onToggleTag={vi.fn()}
        onClearTags={vi.fn()}
      />,
    );

    fireEvent.click(getByRole("button", { name: "Filter by tags" }));
    fireEvent.change(getByLabelText("Search tags by starting letters"), {
      target: { value: "k" },
    });

    const group = getByLabelText("Available tags");
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent?.replace(/\d+/g, "").trim())).toEqual([
      "kindness",
      "karma",
    ]);
  });

  it("supports selecting multiple tags and clearing them", () => {
    const onToggleTag = vi.fn();
    const onClearTags = vi.fn();
    const { getByRole, getByText } = render(
      <TagFilterButton
        tagCounts={SAMPLE_TAGS}
        selectedTags={["kindness", "rain"]}
        onToggleTag={onToggleTag}
        onClearTags={onClearTags}
      />,
    );

    fireEvent.click(getByRole("button", { name: "Filter by tags (2 selected)" }));
    fireEvent.click(getByRole("button", { name: /poetry/i }));
    expect(onToggleTag).toHaveBeenCalledWith("poetry");

    fireEvent.click(getByText("Clear tags"));
    expect(onClearTags).toHaveBeenCalledTimes(1);
  });
});
