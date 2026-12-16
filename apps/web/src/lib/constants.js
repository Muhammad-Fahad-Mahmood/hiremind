// Fixed vocabularies shared by the pages. They mirror the API's own lists (apps/api/src/models/Application.js).
export const STAGES = ['Applied', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Hired'];
// What the candidate sees for each stage.
export const studentStatus = { Applied: 'Applied', Screening: 'Under review', Shortlisted: 'Shortlisted', Interview: 'Interview', Offer: 'Offer', Hired: 'Hired', Rejected: 'Not selected', Withdrawn: 'Withdrawn' };
export const REJECTION_REASONS = ['Skills mismatch', 'Insufficient experience', 'Location / work mode', 'Salary expectations', 'Position filled', 'Candidate withdrew', 'Other'];
