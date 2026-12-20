// Opening a device in the constructor can block the first tap. Where supported,
// resume in the gesture, then connect to the system default asynchronously.
// Only hand the context to the mixer once it has an audible output.
export async function openOutput() {
  if (typeof AudioContext.prototype.setSinkId === "function") {
    let output;
    try {
      output = new AudioContext({ sinkId:{ type:"none" } });
      if (output.sinkId?.type === "none") {
        await Promise.all([output.resume(), (async () => output.setSinkId(""))()]);
        // The switch can resolve between the device's suspend and resume events.
        // Wait for that resume so a pending mute cannot be undone by it.
        if (output.state === "suspended") await output.resume();
      } else await output.resume();
      return output;
    } catch {
      // Some engines expose setSinkId but disallow routing in this document.
      output?.close().catch(() => {});
    }
  }
  const output = new AudioContext();
  try {
    await output.resume();
    return output;
  } catch (error) {
    output.close().catch(() => {});
    throw error;
  }
}
