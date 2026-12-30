import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { useAudioStore } from "../src/stores/audioStore.ts";

function setup() {
  const audio = Object.assign(new EventTarget(), {
    src: "",
    currentTime: 0,
    pause() {},
    async play() {
      this.dispatchEvent(new Event("play"));
    },
  });
  useAudioStore.setState({ audioEl: audio as unknown as HTMLAudioElement });
  const store = useAudioStore.getState();
  store._attachListeners(store.audioEl!);
  return { audio, store };
}

afterEach(() => useAudioStore.setState(useAudioStore.getInitialState()));

test("a failed preview gives one consistent message and can be retried", async () => {
  const { audio, store } = setup();
  const play = audio.play;
  audio.play = async () => {
    audio.dispatchEvent(new Event("error"));
    throw new Error("Browser-specific media error");
  };
  store.play("1", "track");
  const message = useAudioStore.getState().error;
  await Promise.resolve();
  assert.match(message ?? "", /try again/i);
  assert.equal(useAudioStore.getState().error, message);
  assert.equal(useAudioStore.getState().isLoading, false);

  audio.play = play;
  store.toggle("1", "track");
  assert.equal(useAudioStore.getState().error, null);
  assert.equal(useAudioStore.getState().isPlaying, true);
});

test("a late failure from a previous track leaves the next preview playing", async () => {
  const { audio, store } = setup();
  const play = audio.play;
  audio.play = async () => { throw new Error("Old track failed"); };
  store.play("1", "first");
  audio.play = play;
  store.play("2", "second");
  await Promise.resolve();
  assert.equal(useAudioStore.getState().error, null);
  assert.equal(useAudioStore.getState().isPlaying, true);
  assert.equal(useAudioStore.getState().currentSongId, "2");
});
