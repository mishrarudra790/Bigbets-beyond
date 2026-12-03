// SAMPLE DATA FOR DEVELOPMENT ONLY. Every record is flagged isSample and named "Sample ...".
//   npm run seed        add sample content
//   npm run seed:clear  remove it
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { isProd } from '../src/config/env';
import { Registration, Room, Session, Speaker, Ticket, getEvent } from '../src/models';

const at = (time: string) => new Date(`2027-01-23T${time}:00+05:30`);

async function clear() {
  const tickets = await Ticket.find({ isSample: true }).distinct('_id');
  const used = await Registration.find({ ticketId: { $in: tickets } }).distinct('ticketId');
  if (used.length) {
    await Ticket.updateMany({ _id: { $in: used } }, { enabled: false });
    console.log('Sample tickets with registrations were disabled rather than deleted.');
  }
  await Ticket.deleteMany({ isSample: true, _id: { $nin: used } });
  await Promise.all([Speaker, Session, Room].map((m: any) => m.deleteMany({ isSample: true })));
}

async function seed() {
  if (await Speaker.exists({ isSample: true })) return console.log('Sample data already present.');

  const speakers = await Speaker.create(
    [
      ['Sample Speaker One', 'Chief AI Officer', 'Example Labs', 'India'],
      ['Sample Speaker Two', 'Founder & CEO', 'Example Ventures', 'Singapore'],
      ['Sample Speaker Three', 'Research Director', 'Example Institute', 'United Kingdom'],
      ['Sample Speaker Four', 'VP, Transformation', 'Example Group', 'United States'],
    ].map(([name, designation, organization, country], order) => ({
      name, designation, organization, country, order, isSample: true,
      biography: 'Placeholder biography for development. Replace this profile with a confirmed speaker from the admin dashboard.',
    })),
  );

  const rooms = await Room.create(
    ['AI Strategy', 'Founders', 'Future of Work'].map((topic, i) => ({
      name: `Sample Room: ${topic}`,
      description: `A small leader-led discussion on ${topic.toLowerCase()}.`,
      qaInfo: 'Open Q&A during the final 15 minutes.',
      leaderId: speakers[i]._id,
      capacity: 25 - i * 2,
      meetingUrl: 'https://meet.example.com/sample-room',
      isSample: true,
    })),
  );

  const sessions = await Session.create(
    [
      { title: 'Sample: Opening Keynote – The AI Decade', category: 'Keynote', speakerId: speakers[0]._id, startTime: at('10:00'), endTime: at('10:45') },
      { title: 'Sample: Building AI-First Companies', category: 'Entrepreneurship', speakerId: speakers[1]._id, startTime: at('11:00'), endTime: at('11:45') },
      { title: 'Sample: Frontiers of AI Research', category: 'AI Innovation', speakerId: speakers[2]._id, startTime: at('12:00'), endTime: at('12:45') },
      { title: 'Sample: Leading Business Transformation', category: 'Leadership', speakerId: speakers[3]._id, startTime: at('14:00'), endTime: at('14:45') },
      { title: 'Sample: Strategy Roundtable', category: 'Virtual Room', speakerId: speakers[0]._id, roomId: rooms[0]._id, startTime: at('15:00'), endTime: at('16:00') },
    ].map((s) => ({ ...s, description: 'Placeholder session description for development.', isSample: true })),
  );
  for (const s of speakers) await Speaker.updateOne({ _id: s._id }, { sessionIds: sessions.filter((x) => x.speakerId?.equals(s._id)).map((x) => x._id) });
  await Room.updateOne({ _id: rooms[0]._id }, { sessionId: sessions[4]._id });

  const deadline = at('09:00');
  const tickets: [string, number, number, boolean, string[]][] = [
    ['Free Application', 0, 200, true, ['Main-stage sessions', 'Reviewed by the organizing team']],
    ['Standard Pass', 1999, 150, false, ['All main-stage sessions', 'Digital certificate']],
    ['Premium Pass', 4999, 80, false, ['Everything in Standard', 'Leader-led virtual room', 'Session recordings']],
    ['VIP Pass', 9999, 25, false, ['Everything in Premium', 'Priority room placement', 'Speaker networking']],
  ];
  for (const [order, [name, price, capacity, requiresApproval, benefits]] of tickets.entries()) {
    if (await Ticket.exists({ name })) continue;
    await Ticket.create({ name, price, capacity, available: capacity, requiresApproval, benefits, order, bookingDeadline: deadline, isSample: true });
  }

  await getEvent();
  console.log('Sample data created. The event is still unpublished: publish it from the admin dashboard.');
}

async function main() {
  if (isProd) throw new Error('Refusing to touch sample data with NODE_ENV=production');
  await connectDb();
  if (process.argv.includes('--clear')) {
    await clear();
    console.log('Sample data removed.');
  } else await seed();
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
