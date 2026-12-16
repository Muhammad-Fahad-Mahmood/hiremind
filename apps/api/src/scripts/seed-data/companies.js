// Companies on the platform. comp-001 (Nexora) is the logged-in recruiter's company.
export const companies = [
  {
    id: 'comp-001', name: 'Nexora Technologies', initials: 'NX', color: 'bg-brand-600',
    industry: 'Logistics software', size: '120–200 employees', founded: 2016,
    location: 'Lahore, Pakistan', website: 'nexora.example.com', verified: true, plan: 'Growth',
    about: 'Nexora builds fleet management and last-mile delivery software for logistics operators across Pakistan and the Gulf. Its platform dispatches over 80,000 deliveries a day.',
    benefits: ['Health insurance for family', 'Annual performance bonus', 'Hybrid work (3 days office)', 'Learning budget PKR 60,000/year', 'Provident fund'],
    techStack: ['Node.js', 'MongoDB', 'React', 'AWS', 'Docker', 'Redis'],
    rating: 4.3, openJobs: 3, joined: '2025-02-11', recruiters: 4,
  },
  {
    id: 'comp-002', name: 'Cloudline Systems', initials: 'CL', color: 'bg-sky-600',
    industry: 'Cloud services', size: '200–500 employees', founded: 2012,
    location: 'Karachi, Pakistan', website: 'cloudline.example.com', verified: true, plan: 'Enterprise',
    about: 'Cloudline runs managed cloud and SaaS products for banks and retail chains, with engineering teams in Karachi and Dubai.',
    benefits: ['OPD + IPD medical', 'Fuel allowance', 'Fully remote option', 'Certification reimbursement'],
    techStack: ['Node.js', 'React', 'Kubernetes', 'PostgreSQL'], rating: 4.1, openJobs: 2, joined: '2025-01-05', recruiters: 6,
  },
  {
    id: 'comp-003', name: 'Datavine Analytics', initials: 'DV', color: 'bg-amber-600',
    industry: 'Data & AI consulting', size: '50–100 employees', founded: 2019,
    location: 'Islamabad, Pakistan', website: 'datavine.example.com', verified: true, plan: 'Growth',
    about: 'Datavine helps telecom and retail companies turn their data into forecasting and customer analytics products.',
    benefits: ['Medical insurance', 'Flexible hours', 'Conference sponsorship'],
    techStack: ['Python', 'PyTorch', 'SQL', 'Airflow'], rating: 4.4, openJobs: 1, joined: '2025-04-19', recruiters: 2,
  },
  {
    id: 'comp-004', name: 'Finlytic', initials: 'FL', color: 'bg-emerald-600',
    industry: 'Fintech', size: '50–100 employees', founded: 2020,
    location: 'Karachi, Pakistan', website: 'finlytic.example.com', verified: true, plan: 'Starter',
    about: 'Finlytic builds lending and credit-scoring infrastructure for microfinance banks.',
    benefits: ['Medical insurance', 'Stock options', 'Hybrid work'],
    techStack: ['Python', 'Django', 'PostgreSQL', 'AWS'], rating: 3.9, openJobs: 1, joined: '2025-06-02', recruiters: 1,
  },
  {
    id: 'comp-005', name: 'Orbit Labs', initials: 'OL', color: 'bg-rose-600',
    industry: 'Software services', size: '20–50 employees', founded: 2021,
    location: 'Lahore, Pakistan', website: 'orbitlabs.example.com', verified: true, plan: 'Starter',
    about: 'Orbit Labs is a product studio building web and mobile apps for startups in the UK and Pakistan.',
    benefits: ['Medical allowance', 'Friday half-day', 'Mentorship program'],
    techStack: ['React', 'Node.js', 'Firebase'], rating: 4.0, openJobs: 1, joined: '2025-08-14', recruiters: 1,
  },
  {
    id: 'comp-006', name: 'Zenpay', initials: 'ZP', color: 'bg-indigo-600',
    industry: 'Payments', size: '100–200 employees', founded: 2018,
    location: 'Lahore, Pakistan', website: 'zenpay.example.com', verified: true, plan: 'Growth',
    about: 'Zenpay is a digital wallet and merchant payments app with 2 million monthly users.',
    benefits: ['Medical insurance', 'Lunch provided', 'Annual bonus'],
    techStack: ['Flutter', 'Go', 'PostgreSQL'], rating: 4.2, openJobs: 1, joined: '2025-03-28', recruiters: 3,
  },
  {
    id: 'comp-007', name: 'Kestrel Health', initials: 'KH', color: 'bg-teal-700',
    industry: 'Health tech', size: '50–100 employees', founded: 2017,
    location: 'Remote (Pakistan)', website: 'kestrelhealth.example.com', verified: true, plan: 'Starter',
    about: 'Kestrel Health builds telemedicine and clinic management software.',
    benefits: ['Fully remote', 'Medical insurance', 'Home office allowance'],
    techStack: ['AWS', 'Linux', 'Python'], rating: 4.0, openJobs: 1, joined: '2025-07-07', recruiters: 1,
  },
  {
    id: 'comp-008', name: 'Tradewise', initials: 'TW', color: 'bg-orange-600',
    industry: 'E-commerce', size: '200–500 employees', founded: 2015,
    location: 'Lahore, Pakistan', website: 'tradewise.example.com', verified: true, plan: 'Enterprise',
    about: 'Tradewise is an online marketplace for electronics and home goods.',
    benefits: ['Stipend PKR 60,000', 'Return offer for top interns'],
    techStack: ['Node.js', 'React', 'MongoDB'], rating: 4.1, openJobs: 1, joined: '2025-01-22', recruiters: 5,
  },
  // Pending / flagged companies (visible in the admin verification queue)
  {
    id: 'comp-009', name: 'Quantix Global Solutions', initials: 'QG', color: 'bg-ink-500',
    industry: 'IT outsourcing', size: '1–10 employees', founded: 2026, location: 'Karachi, Pakistan',
    website: 'quantix-global.example.net', verified: false, verification: 'pending', plan: 'Free',
    about: 'Offshore IT staffing.', benefits: [], techStack: [], rating: null, openJobs: 0, joined: '2026-11-27', recruiters: 1,
  },
  {
    id: 'comp-010', name: 'Brightpath Careers Intl', initials: 'BC', color: 'bg-ink-500',
    industry: 'Recruitment agency', size: '1–10 employees', founded: 2026, location: 'Unknown',
    website: 'brightpath-jobs.example.biz', verified: false, verification: 'pending', plan: 'Free',
    about: 'Overseas job placement.', benefits: [], techStack: [], rating: null, openJobs: 6, joined: '2026-11-29', recruiters: 1,
  },
  {
    id: 'comp-011', name: 'Saffron Digital', initials: 'SD', color: 'bg-ink-500',
    industry: 'Digital agency', size: '20–50 employees', founded: 2019, location: 'Islamabad, Pakistan',
    website: 'saffrondigital.example.com', verified: false, verification: 'pending', plan: 'Free',
    about: 'Branding, web and performance marketing agency.', benefits: [], techStack: ['WordPress', 'React'], rating: null, openJobs: 0, joined: '2026-11-26', recruiters: 2,
  },
];

export const companyById = (id) => companies.find((c) => c.id === id);
