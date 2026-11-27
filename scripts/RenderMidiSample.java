import javax.sound.midi.*;
import javax.sound.sampled.*;
import com.sun.media.sound.AudioSynthesizer;
import java.io.File;
import java.util.*;

/** Offline draft MIDI excerpt renderer. Requires an OpenJDK with Gervill. */
public class RenderMidiSample {
    record Entry(long tick, MidiMessage message) {}
    static double secondsAt(List<Entry> entries, long wanted, int resolution) {
        double seconds = 0, tempo = 500000;
        long previous = 0;
        for (Entry entry : entries) {
            if (entry.tick() > wanted) break;
            seconds += (entry.tick() - previous) * tempo / resolution / 1000000.0;
            previous = entry.tick();
            if (entry.message() instanceof MetaMessage meta && meta.getType() == 0x51) {
                byte[] b = meta.getData(); tempo = ((b[0] & 255) << 16) | ((b[1] & 255) << 8) | (b[2] & 255);
            }
        }
        return seconds + (wanted - previous) * tempo / resolution / 1000000.0;
    }
    public static void main(String[] args) throws Exception {
        if (args.length != 5) throw new IllegalArgumentException("input.mid track-name output.wav first-bar last-bar (4/4)");
        Sequence sequence = MidiSystem.getSequence(new File(args[0]));
        if (sequence.getDivisionType() != Sequence.PPQ) throw new IllegalArgumentException("PPQ MIDI required");
        Track selected = null;
        for (Track track : sequence.getTracks()) for (int i = 0; i < track.size(); i++) {
            if (track.get(i).getMessage() instanceof MetaMessage meta && meta.getType() == 3 && new String(meta.getData(), java.nio.charset.StandardCharsets.UTF_8).equals(args[1])) selected = track;
        }
        if (selected == null) throw new IllegalArgumentException("Track not found: " + args[1]);
        List<Entry> entries = new ArrayList<>();
        for (Track track : sequence.getTracks()) for (int i = 0; i < track.size(); i++) {
            MidiEvent e = track.get(i);
            if ((e.getMessage() instanceof MetaMessage meta && meta.getType() == 0x51) || (track == selected && e.getMessage() instanceof ShortMessage)) entries.add(new Entry(e.getTick(), e.getMessage()));
        }
        entries.sort(Comparator.comparingLong(Entry::tick));
        int resolution = sequence.getResolution();
        long firstTick = (Long.parseLong(args[3]) - 1) * 4 * resolution;
        long endTick = Long.parseLong(args[4]) * 4 * resolution;
        double firstSecond = secondsAt(entries, firstTick, resolution), endSecond = secondsAt(entries, endTick, resolution);
        AudioSynthesizer synth = (AudioSynthesizer) MidiSystem.getSynthesizer();
        AudioFormat format = new AudioFormat(44100, 16, 2, true, false);
        try {
            AudioInputStream stream = synth.openStream(format, Map.of("reverb", false, "chorus", false));
            Receiver receiver = synth.getReceiver();
            int noteCount = 0;
            for (Entry e : entries) if (e.message() instanceof ShortMessage message) {
                if (e.tick() >= endTick) continue;
                boolean note = message.getCommand() == ShortMessage.NOTE_ON || message.getCommand() == ShortMessage.NOTE_OFF;
                if (note && e.tick() < firstTick) continue;
                long micros = Math.max(0, Math.round((secondsAt(entries, e.tick(), resolution) - firstSecond) * 1000000));
                receiver.send(message, micros);
                if (message.getCommand() == ShortMessage.NOTE_ON && message.getData2() > 0) noteCount++;
            }
            if (noteCount == 0) throw new IllegalArgumentException("This excerpt contains no note attacks; choose another measure range.");
            long endMicros = Math.round((endSecond - firstSecond) * 1000000);
            for (int channel = 0; channel < 16; channel++) {
                ShortMessage off = new ShortMessage(); off.setMessage(ShortMessage.CONTROL_CHANGE, channel, 123, 0); receiver.send(off, endMicros);
            }
            long frames = (long) ((endSecond - firstSecond + 1.5) * format.getSampleRate());
            try (AudioInputStream limited = new AudioInputStream(stream, format, frames)) { AudioSystem.write(limited, AudioFileFormat.Type.WAVE, new File(args[2])); }
            System.out.println(args[1] + ": " + noteCount + " note attacks, bars " + args[3] + "-" + args[4] + ", " + (endSecond - firstSecond) + " seconds plus release.");
        } finally { synth.close(); }
    }
}
