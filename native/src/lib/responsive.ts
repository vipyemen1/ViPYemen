import { useWindowDimensions } from "react-native";

/**
 * Shared layout metrics for phones, foldables and tablets. Keeps content from
 * stretching edge-to-edge on large screens and exposes a column count so the
 * grids can use the extra room instead of showing one oversized card.
 */
export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 768;
  const isWide = width >= 1024;
  const pagePadding = isWide ? 32 : isTablet ? 24 : 16;
  const maxContentWidth = isWide ? 1120 : 960;
  const columns = isWide ? 3 : isTablet ? 2 : 1;

  return { width, height, isTablet, isWide, pagePadding, maxContentWidth, columns };
}
