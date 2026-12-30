import { shortDate } from './format.jsx';

export function JobCards({ jobs }) {
  return (
    <ul className="jobs">
      {jobs.map((job) => (
        <li key={job.link}>
          <h4>{job.title}</h4>
          <p className="facts">
            {[job.company, job.place, job.mode, job.experience].filter(Boolean).join(' · ')}
          </p>
          {job.reason && <p>{job.reason}</p>}
          {job.matched?.length > 0 && <p className="skills"><b>You have</b> {job.matched.join(', ')}</p>}
          {job.missing?.length > 0 && <p className="skills"><b>Also asked for</b> {job.missing.join(', ')}</p>}
          {job.limited && job.reason !== undefined && <p className="facts">Only a short summary could be read. Check the job page for everything it asks for.</p>}
          <footer>
            <a href={job.link} target="_blank" rel="noreferrer">View job</a>
            {job.posted && <span>Posted {shortDate(job.posted)}</span>}
          </footer>
        </li>
      ))}
    </ul>
  );
}
