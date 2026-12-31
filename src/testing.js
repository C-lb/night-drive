// window.__drive: what tests in a browser use to look at the drive and to steer it.

export function exposeDrive(app) {
  const { session, stage } = app, { effects, city, view, post, shading, scaler, frames, lamp } = stage;
  window.__drive = {
    state: session.state, renderer: app.renderer, plan: app.plan, effects, city, view, post, shading, scaler, frames, lamp, stage,
    session, flight: app.flight, audio: app.audio, music: app.music, display: app.display,
    begin: app.begin, go: app.go, // begin(choices) is the start screen's button
    get mode() { return app.mode; },
    get network() { return session.network; },
    // Hits by who was driving, times stuck and put back, metres, turns, and pieces of the city
    get counts() { return { ...session.counts, waiting: city.stream.waiting, shown: city.stream.shown.size, cars: session.cars.length }; },
    get time() { return session.time; },
    set time(value) { session.time = value; },
    get timeScale() { return app.timeScale; },
    set timeScale(value) { app.timeScale = Math.max(0, Number(value) || 0); },
    // Drives in place of the keyboard, or null to give it back
    setInput(controls) { app.drive(controls); if (controls) session.setFsd(false); },
    setFsd(on) { app.drive(null); session.setFsd(Boolean(on)); },
    // On a roadtrip: seconds into its day of 1200 (render/trip/day.js), and whether the time is held
    get hour() { return stage.clock?.seconds; },
    set hour(value) { if (stage.clock) stage.clock.seconds = value; },
    setHeld(on) { stage.clock?.hold(Boolean(on)); },
    setFlying(on) { app.fly(Boolean(on)); },
    // place: {x, z, heading, speed?}. Resolves when the streets there are built.
    teleport: place => app.put(place),
    // Puts the camera somewhere: {x, y, z, heading, pitch, fov}, or null to follow the car.
    look: place => app.see(place),
  };
}
