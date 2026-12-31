// What each key does that isn't for steering or the pedals (see input.js for which keys).
//
// trip: whether this is a roadtrip, where the time of day can be held. mode() and go(mode): see main.js.

export function createActions({ session, stage, display, audio, music, trip, mode, go, toggleFsd }) {
  return {
    fsd: toggleFsd,
    lane() { session.toLane(); display.say('Back in the lane'); },
    camera() { stage.view.setMode(stage.view.mode === 'chase' ? 'low' : 'chase'); },
    time() { if (trip) display.say(stage.clock.hold() ? 'Time of day held' : 'Time of day runs on'); },
    indicate: way => session.indicate(way),
    hideUi() { display.setAway(!display.away); if (display.away) display.say('Display hidden. Press H to show it.'); },
    mute() { audio.setMuted(!audio.muted); display.say(audio.muted ? 'Car sound off' : 'Car sound on'); },
    pause() { if (mode() === 'driving') go('paused'); else if (mode() === 'paused') go('driving'); },
    play: () => music.toggle(), previous: () => music.previous(), next: () => music.next(),
  };
}
