import { AVAILABILITY_CHANGED } from '../availability/AvailabilityTracker.js';

const HEARTBEAT_MS = 25_000;

/**
 * @param {import('../availability/AvailabilityTracker.js').AvailabilityTracker} tracker
 */
export function createAvailabilityController(tracker) {
  return {
    /** Point-in-time free/capacity counts per floor and size. */
    snapshot(req, res) {
      res.json(tracker.snapshot());
    },

    /**
     * Server-Sent Events stream for display boards and apps.
     * Sends the current snapshot first, then one event per spot change.
     */
    stream(req, res) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`event: snapshot\ndata: ${JSON.stringify(tracker.snapshot())}\n\n`);

      const onChange = (event) => res.write(`event: availability\ndata: ${JSON.stringify(event)}\n\n`);
      tracker.on(AVAILABILITY_CHANGED, onChange);

      const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), HEARTBEAT_MS);
      heartbeat.unref();

      req.on('close', () => {
        clearInterval(heartbeat);
        tracker.off(AVAILABILITY_CHANGED, onChange);
      });
    },
  };
}
