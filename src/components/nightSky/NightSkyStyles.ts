import { Platform, StyleSheet } from "react-native";

export const NIGHT_GLASS_FILL = "rgba(12, 18, 36, 0.82)";
export const NIGHT_GLASS_EDGE = "rgba(255, 255, 255, 0.12)";

const POEM_SERIF_FONT = Platform.select({
  ios: "Songti SC",
  android: "serif",
  default: "serif",
});

export const nightSkyStyles = StyleSheet.create({
  rootOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 60,
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  absolute: {
    position: "absolute",
  },
  bloodMoonTint: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(127, 29, 29, 0.16)",
  },
  moonCard: {
    position: "absolute",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(233, 210, 178, 0.2)",
    backgroundColor: "rgba(10, 18, 38, 0.78)",
    paddingHorizontal: 13,
    paddingVertical: 10,
    zIndex: 9,
  },
  moonCardTitle: {
    fontFamily: POEM_SERIF_FONT,
    color: "#FDE68A",
    fontSize: 12.5,
    fontWeight: "600",
    letterSpacing: 1.4,
  },
  moonCardNote: {
    color: "rgba(226, 232, 240, 0.78)",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  headerWrap: {
    position: "absolute",
    left: 18,
    zIndex: 7,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: NIGHT_GLASS_EDGE,
  },
  celestialQuietText: {
    marginTop: 8,
    marginLeft: 2,
    color: "rgba(224, 242, 254, 0.56)",
    fontSize: 11,
    letterSpacing: 1.5,
  },
  wishStatusText: {
    color: "rgba(253, 230, 138, 0.88)",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
    marginLeft: 2,
    letterSpacing: 0.6,
  },
  skyBannerWrap: {
    position: "absolute",
    left: 24,
    right: 24,
    alignItems: "center",
    zIndex: 9,
  },
  skyBannerPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    backgroundColor: "rgba(10, 16, 34, 0.64)",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  skyBannerText: {
    color: "rgba(245, 242, 234, 0.92)",
    fontSize: 11.5,
    letterSpacing: 0.5,
    textAlign: "center",
  },
  pureRestoreWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 8,
  },
  pureRestorePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: NIGHT_GLASS_EDGE,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  pureRestoreText: {
    color: "rgba(226, 232, 240, 0.84)",
    fontSize: 11.5,
    letterSpacing: 1.5,
  },
  bottomMistWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 7,
  },
  panelWrap: {
    position: "absolute",
    zIndex: 8,
  },
  constellationLead: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  constellationLeadName: {
    fontFamily: POEM_SERIF_FONT,
    color: "rgba(248, 232, 196, 0.86)",
    fontSize: 12.5,
    letterSpacing: 4.5,
  },
  constellationDotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 7,
  },
  constellationDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  constellationDotLit: {
    backgroundColor: "#FDE68A",
    shadowColor: "#FDE68A",
    shadowOpacity: 0.85,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  constellationDotDim: {
    backgroundColor: "rgba(226, 232, 240, 0.22)",
  },
  constellationDoneLine: {
    width: 28,
    height: 1,
    marginTop: 8,
    borderRadius: 1,
    backgroundColor: "rgba(253, 230, 138, 0.36)",
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  iconActionBtnPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  goFarmTextBtn: {
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  goFarmText: {
    color: "rgba(253, 230, 138, 0.88)",
    fontSize: 12,
    letterSpacing: 1,
  },
});
