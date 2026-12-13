import ColumnList from "./ColumnList.astro";
import ContentImage from "./ContentImage.astro";
import ContentVideo from "./ContentVideo.astro";
import FlowStrip from "./FlowStrip.astro";
import ImageGrid from "./ImageGrid.astro";
import KeyPoints from "./KeyPoints.astro";
import MediaSplit from "./MediaSplit.astro";
import ProjectSummary from "./ProjectSummary.astro";
import TerminalBlock from "./TerminalBlock.astro";
import ImageContainer from "../ui/ImageContainer.astro";

// Available in every entry under src/content without an import. Components
// that hydrate (`client:*`) still have to be imported where they are used.
export const mdxComponents = {
  ColumnList,
  ContentImage,
  ContentVideo,
  FlowStrip,
  ImageContainer,
  ImageGrid,
  KeyPoints,
  MediaSplit,
  ProjectSummary,
  TerminalBlock,
};
