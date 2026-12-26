// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CallControls } from "./call-controls";
import { type ParticipantView, ParticipantsPanel } from "./participants-panel";
import { SidePanelTabs } from "./side-panel-tabs";
import { VoiceTiles } from "./voice-tiles";

const nothing = () => {};

const me: ParticipantView = {
  identity: "me",
  name: "Bob",
  isLocal: true,
  isSpeaking: false,
  isSharing: false,
  isHost: true,
  micOn: true,
};
const ada: ParticipantView = {
  ...me,
  identity: "ada",
  name: "Ada",
  isLocal: false,
  isHost: false,
};

function controls() {
  return (
    <CallControls
      canChooseSpeaker
      canShare
      deafened={false}
      micAllowed
      micId=""
      muted={false}
      noiseCancellation
      onChooseMic={nothing}
      onChooseSpeaker={nothing}
      onLeave={nothing}
      onToggleDeafen={nothing}
      onToggleMute={nothing}
      onToggleNoiseCancellation={nothing}
      onToggleScreenShare={nothing}
      reconnecting={false}
      sharing={false}
      speakerId=""
    />
  );
}

describe("call controls", () => {
  it("has five buttons", () => {
    render(controls());
    expect(screen.getAllByRole("button")).toHaveLength(5);
  });

  it("closes the settings on Escape, on a press elsewhere, and on its button", async () => {
    render(controls());
    const button = screen.getByRole("button", { name: "Audio settings" });
    const menu = () => screen.queryByRole("group", { name: "Audio settings" });

    await userEvent.click(button);
    const toggle = screen.getByRole("switch");
    await userEvent.click(toggle);
    expect(menu()).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(menu()).toBeNull();
    expect(button).toHaveFocus();

    await userEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(menu()).toBeNull();

    await userEvent.click(button);
    await userEvent.click(button);
    expect(menu()).toBeNull();
  });
});

describe("people list", () => {
  function people(isHost: boolean, locked = false, onToggleLock = nothing) {
    return (
      <ParticipantsPanel
        canModerate={isHost}
        isHost={isHost}
        linkCopied={false}
        lockDisabled={false}
        locked={locked}
        onCopyInvite={nothing}
        onMute={nothing}
        onRemove={nothing}
        onToggleLock={onToggleLock}
        onVolumeChange={nothing}
        participants={[me, ada]}
        volumes={{}}
      />
    );
  }

  it("lets everyone invite but only the host lock the room", async () => {
    const onToggleLock = vi.fn();
    const { rerender } = render(people(false));
    expect(screen.getByRole("button", { name: /copy invite link/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /lock room/i })).toBeNull();

    rerender(people(true, false, onToggleLock));
    await userEvent.click(screen.getByRole("button", { name: "Lock room" }));
    expect(onToggleLock).toHaveBeenCalledOnce();
    rerender(people(true, true));
    expect(screen.getByRole("button", { name: "Unlock room" })).toBeInTheDocument();
  });
});

describe("side panel tabs", () => {
  it("says how much chat is unread and which panel is shown", async () => {
    const onSelect = vi.fn();
    render(<SidePanelTabs onSelect={onSelect} peopleCount={2} selected="people" unread={3} />);
    expect(screen.getByRole("button", { name: "People (2)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Chat, 3 unread" }));
    expect(onSelect).toHaveBeenCalledWith("chat");
  });
});

describe("voice tiles", () => {
  it("lights up whoever speaks and marks a microphone that is off", () => {
    render(<VoiceTiles participants={[{ ...me, micOn: false }, { ...ada, isSpeaking: true }]} />);
    const [mine, hers] = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(mine).toHaveTextContent("You");
    expect(within(mine).getByLabelText("Microphone off")).toBeInTheDocument();
    expect(hers).toHaveClass("speaking");
    expect(within(hers).queryByLabelText("Microphone off")).toBeNull();
    expect(screen.queryByText(/nobody else/i)).toBeNull();
  });

  it("tells someone alone how to invite people", () => {
    render(<VoiceTiles participants={[me]} />);
    expect(screen.getByText(/nobody else is here yet/i)).toBeInTheDocument();
  });
});
