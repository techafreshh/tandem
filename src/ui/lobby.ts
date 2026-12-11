import {
  createRoleAssignments,
  type InputSource,
  type RoleAssignments,
  type RoleId,
} from "../input/roles";

function cabinetText(source: InputSource, roleLabel: "STEER" | "HOP"): string {
  if (source.kind === "human") return `P${source.player} — ${roleLabel}`;
  if (source.kind === "script") return `SCRIPT — ${roleLabel}`;
  return `BOT — ${roleLabel}`;
}

export function steerCabinetText(assignments: RoleAssignments): string {
  return cabinetText(assignments.steer, "STEER");
}

export function hopCabinetText(assignments: RoleAssignments): string {
  return cabinetText(assignments.hop, "HOP");
}

export function hudLabelText(
  role: RoleId,
  assignments: RoleAssignments,
): string {
  const label = role === "steer" ? "STEER" : "HOP";
  const source = assignments[role];
  if (source.kind === "human") return `you = ${label} (P${source.player})`;
  if (source.kind === "script") return `SCRIPT = ${label}`;
  return `BOT = ${label}`;
}

export function soloBothText(assignments: RoleAssignments): string {
  return assignments.soloBoth ? "SOLO BOTH ROLES" : "";
}

export interface Lobby {
  update: (assignments: RoleAssignments) => void;
  dismissPressToPlay: () => void;
}

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`lobby element missing: #${id}`);
  return element;
}

/** Wires the lobby cabinets/HUD to role assignments; stays mounted in play. */
export function mountLobby(
  assignments: RoleAssignments = createRoleAssignments(),
): Lobby {
  const steerCabinet = requiredElement("cabinet-steer");
  const hopCabinet = requiredElement("cabinet-hop");
  const hudSteer = requiredElement("hud-steer");
  const hudHop = requiredElement("hud-hop");
  const soloBoth = requiredElement("solo-both");
  const pressToPlay = requiredElement("press-to-play");

  const lobby: Lobby = {
    update(current: RoleAssignments) {
      steerCabinet.textContent = steerCabinetText(current);
      hopCabinet.textContent = hopCabinetText(current);
      hudSteer.textContent = hudLabelText("steer", current);
      hudHop.textContent = hudLabelText("hop", current);
      soloBoth.textContent = soloBothText(current);
      if (current.soloBoth) {
        soloBoth.removeAttribute("hidden");
      } else {
        soloBoth.setAttribute("hidden", "");
      }
    },
    dismissPressToPlay() {
      pressToPlay.classList.add("dismissed");
    },
  };

  lobby.update(assignments);
  return lobby;
}
