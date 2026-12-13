import mongoose from 'mongoose';

// Structured candidate profile = output of AI resume parsing (C1) + skill normalization (C3), editable by the student.
// No gender, age, photo or marital status: these are never stored here and never used in matching.
const experience = new mongoose.Schema({ title: String, company: String, location: String, start: String, end: { type: String, default: null }, bullets: [String] }, { _id: false });
const education = new mongoose.Schema({ degree: String, field: String, school: String, start: String, end: String, cgpa: String }, { _id: false });

const profileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  headline: String,
  summary: String,
  location: String,
  phone: String,
  relocate: { type: Boolean, default: false },
  focus: [String],
  skills: [String],
  education: [education],
  experience: [experience],
  projects: [{ _id: false, name: String, desc: String, tech: [String] }],
  certifications: [{ _id: false, name: String, issuer: String, year: String }],
  links: { portfolio: String, github: String, linkedin: String },
  expectedSalary: Number,
  preferences: { workModes: [String], cities: [String], minSalary: Number, targetRoles: [String], availableFrom: String },
  profileVersion: { type: Number, default: 1 }, // bumps on edit; match scores are cached per version
  seedKey: { type: String, index: true, sparse: true },
}, { timestamps: true });

profileSchema.index({ skills: 1 });
export const StudentProfile = mongoose.model('StudentProfile', profileSchema);
