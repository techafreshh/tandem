export interface CampaignRoomDef {
  index: number;
  name: string;
}

/** Campaign metadata in PRD §7.4 order (index 0-9). Geometry lands per-room later. */
export const CAMPAIGN_ROOMS: readonly CampaignRoomDef[] = [
  { index: 0, name: "Meet your hands" },
  { index: 1, name: "Trust fall" },
  { index: 2, name: "Springs" },
  { index: 3, name: "The long jump" },
  { index: 4, name: "Crumbles" },
  { index: 5, name: "Cannon alley" },
  { index: 6, name: "SWAP!" },
  { index: 7, name: "Escalator" },
  { index: 8, name: "The gauntlet" },
  { index: 9, name: "Finale" },
];
