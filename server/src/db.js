import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config, ROOT } from './config.js';

const { Schema } = mongoose;
const id = Schema.Types.ObjectId;

const chatSchema = new Schema(
  { userId: { type: String, required: true, index: true }, title: { type: String, required: true } },
  { timestamps: true },
);

const messageSchema = new Schema(
  {
    chatId: { type: id, required: true, index: true },
    userId: { type: String, required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    kind: { type: String, enum: ['text', 'resume', 'profile'], default: 'text' },
    text: { type: String, required: true },
    sources: [String], // headings of the passages that were sent to the model
    tools: [String],
    profile: Schema.Types.Mixed, // what was read from a resume, as shown in the chat
    jobs: { type: [Schema.Types.Mixed], default: undefined },
    matched: { type: Boolean, default: false }, // resume matching ran, which is limited per day
    // Saved on the reply they belong to. The two are never mixed.
    rating: { type: String, enum: ['happy', 'neutral', 'unhappy', null], default: null }, // chosen by the user
    aiMood: { type: String, enum: ['happy', 'neutral', 'unhappy', null], default: null }, // guessed by the model
    questionType: { type: String, default: null },
  },
  { timestamps: true },
);
messageSchema.index({ userId: 1, role: 1, createdAt: 1 });
messageSchema.index({ createdAt: 1 });

// One row for every request to Gemini. All token and cost figures come from here.
const callSchema = new Schema(
  {
    chatId: { type: id, index: true },
    messageId: id, // the user message that caused the call
    stage: { type: String, required: true },
    model: { type: String, required: true },
    inputTokens: { type: Number, required: true },
    outputTokens: { type: Number, required: true },
    costUsd: { type: Number, required: true },
    estimated: { type: Boolean, default: false },
    ms: Number,
  },
  { timestamps: true, suppressReservedKeysWarning: true },
);
callSchema.index({ createdAt: 1 });

const unansweredSchema = new Schema({ chatId: id, question: { type: String, required: true } }, { timestamps: true });

// Saved chunk vectors, so a restart does not pay for embedding again.
const vectorSchema = new Schema({ key: { type: String, unique: true }, vectors: [[Number]] });

// One resume profile per user. It is used in every chat until the user deletes it.
const profileSchema = new Schema({ userId: { type: String, unique: true, required: true }, data: Schema.Types.Mixed }, { timestamps: true });

const jobPageSchema = new Schema({ jobId: { type: String, unique: true }, description: String, company: String, posted: Date }, { timestamps: true });

export const Profile = mongoose.model('Profile', profileSchema);
export const JobPage = mongoose.model('JobPage', jobPageSchema);
export const Chat = mongoose.model('Chat', chatSchema);
export const Message = mongoose.model('Message', messageSchema);
export const Call = mongoose.model('Call', callSchema);
export const Unanswered = mongoose.model('Unanswered', unansweredSchema);
export const VectorSet = mongoose.model('VectorSet', vectorSchema);

let localServer;

export async function connectDb() {
  let uri = config.mongoUri;
  if (!uri) {
    if (config.production) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.join(ROOT, '.data', 'mongo');
    fs.mkdirSync(dbPath, { recursive: true });
    localServer = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', dbName: 'alumnx' } });
    uri = localServer.getUri('alumnx');
    console.log('Using local MongoDB in .data/mongo');
  }
  await mongoose.connect(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 10_000 });
}

export async function closeDb() {
  await mongoose.disconnect();
  await localServer?.stop({ doCleanup: false });
}
