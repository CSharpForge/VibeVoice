"use client";

import { Room } from "livekit-client";
import { useEffect, useState } from "react";

export type AudioSettingsProps = {
  noiseCancellation: boolean;
  // Chosen devices, "" for the browser's default one.
  micId: string;
  speakerId: string;
  // Speaker choice needs AudioContext.setSinkId (Chrome and Edge, not yet
  // Firefox or Safari); without it the speaker list is left out.
  canChooseSpeaker: boolean;
  onToggleNoiseCancellation: () => void;
  onChooseMic: (deviceId: string) => void;
  onChooseSpeaker: (deviceId: string) => void;
};

// Noise cancellation, and which microphone and speaker the call uses.
// The choices live only in this tab's memory and are not sent to anyone.
// Devices are listed without asking for permission. Until the browser has
// granted the microphone it hides them (blank ids), so only "System default"
// is offered then, with a hint.
export function AudioSettings({
  noiseCancellation,
  micId,
  speakerId,
  canChooseSpeaker,
  onToggleNoiseCancellation,
  onChooseMic,
  onChooseSpeaker,
}: AudioSettingsProps) {
  const mics = useDevices("audioinput");
  const speakers = useDevices("audiooutput");

  return (
    <>
      <label className="switch-row">
        <span>Noise cancellation</span>
        <input
          checked={noiseCancellation}
          className="switch"
          onChange={onToggleNoiseCancellation}
          role="switch"
          type="checkbox"
        />
      </label>
      <DeviceSelect
        devices={mics}
        label="Microphone"
        onChange={onChooseMic}
        value={micId}
      />
      {canChooseSpeaker ? (
        <DeviceSelect
          devices={speakers}
          label="Speaker"
          onChange={onChooseSpeaker}
          value={speakerId}
        />
      ) : (
        <p className="note">This browser can&apos;t switch speakers. Use your system settings.</p>
      )}
    </>
  );
}

function DeviceSelect({
  label,
  devices,
  value,
  onChange,
}: {
  label: string;
  devices: MediaDeviceInfo[];
  value: string;
  onChange: (deviceId: string) => void;
}) {
  const id = `device-${label.toLowerCase()}`;
  // Browsers list their own "default" entry; the empty value stands for it.
  // Entries with a blank id are devices hidden until permission is granted.
  const choices = devices.filter(
    (device) => device.deviceId !== "default" && device.deviceId !== "",
  );
  const known = value === "" || choices.some((device) => device.deviceId === value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        className="input"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={known ? value : ""}
      >
        <option value="">System default</option>
        {choices.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || `${label} ${index + 1}`}
          </option>
        ))}
      </select>
      {choices.length === 0 ? (
        <p className="note">Allow the microphone to choose a device.</p>
      ) : null}
    </div>
  );
}

// The devices of one kind, kept current when one is plugged in or removed.
function useDevices(kind: MediaDeviceKind) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      Room.getLocalDevices(kind, false)
        .then((list) => {
          if (active) {
            setDevices(list);
          }
        })
        .catch(() => undefined);
    };
    refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, [kind]);
  return devices;
}
