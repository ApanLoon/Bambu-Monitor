import { Database } from "../Database/Database.js";
import { Job, JobState } from "../shared/Job.js";
import { Project } from "../shared/Project.js";
import { GCodeState, ProjectFile } from "../shared/BambuMessages.js";
import { type Change } from "../BambuClient/CompareObjects.js"
import { EventEmitter } from "node:events";
import { Logger } from "../Logger/Logger.js";

export class JobManagerOptions
{
  Logger?  : Logger;
  Database?  : Database;
}
export const JobEvent = Object.freeze (
{
    JobStarted:      "jobstarted",
    JobUpdated:      "jobupdated",
    JobFailed:       "jobfailed",
    JobCompleted:    "jobcompleted",
    JobGetProject:   "jobgetproject"
});

export class JobManager extends EventEmitter
{
    // // Update current job:
    // var noChange = false;
    // switch (change.path)
    // {
    //     case "status.gcode_start_time": 
    //         this._currentJob.startTime = new Date();
    //         this._currentJob.startTime.setTime (Number(change.newValue));
    //     break;
    //     case "status.gcode_file":
    //         this._currentJob.gcodeName = change.newValue !== "" ? change.newValue : this._currentJob.gcodeName;
    //     break; 
    //     case "status.gcode_state":
    //         this._currentJob.state = change.newValue;
    //     break; 
    //     case "status.subtask_name":
    //         this._currentJob.name = change.newValue;
    //     break;
    //     default:
    //         noChange = true;
    //     break;
    // }
    // if (noChange === true)
    // {
    //     return;
    // }
    // if (   this._currentJob.state === GCodeState.Finish
    //     || this._currentJob.state === GCodeState.Idle
    // )
    // {
    //     this.emit (JobEvent.JobCompleted, this._currentJob);
    //     this._currentJob = null;
    //     return;
    // }
    // if (this._currentJob.state === GCodeState.Failed)
    // {
    //     this.emit (JobEvent.JobFailed, this._currentJob);
    //     this._currentJob = null;
    //     return;
    // }
    // this.emit (JobEvent.JobUpdated, this._currentJob);
    
    public CurrentJob : Job | null = null;

    private _options : JobManagerOptions = new JobManagerOptions;
    private _status : any = {};

    constructor(options : Partial<JobManagerOptions>)
    {
        super();
        Object.assign(this._options, options);
    }

    public CancelCurrentJob()
    {
        this.CurrentJob = null;
        this.emit (JobEvent.JobUpdated, this.CurrentJob);
    }
    
    public async HandleStatus(status : any)
    {
        if (this.CurrentJob !== null && this.CurrentJob.Name !== status.subtask_name)
        {
            // The current job doesn't match the running job. What to do?
            this._options.Logger?.Log(`[JobManager.HandleStatus] Current job name "${this.CurrentJob.Name}" does not match the running job name "${status.subtask_name}". Cancelling current job.`);
            this.CancelCurrentJob();
        }

        if (this.CurrentJob === null && (status.gcode_state === GCodeState.Running || status.gcode_state === GCodeState.Pause))
        {
            this.CurrentJob = await this._options.Database?.GetLastPendingJob() ?? null;
            if (this.CurrentJob !== null)
            {
                if (   this.CurrentJob.Name      !== status.subtask_name
                    || this.CurrentJob.GcodeName !== status.gcode_file
                    // TODO: Could this return false positives?
                )
                {
                    // It is NOT the same job as we think that we are starting now, stop the job that is listed as pending the database.
                    this._options.Logger?.Log(`[JobManager.HandleStatus] The last pending job in the database does not match the running job. Cancelling current job.`);
                    this.CancelCurrentJob(); // NOTE: This clears this.CurrentJob, so we will create a new one below.
                }
            }

            if (this.CurrentJob === null)
            {
                // There was no pending job in ther database, create a new one
                this.CurrentJob = new Job();
                this.CurrentJob.StartTime = new Date();
                this.CurrentJob.Name = status.subtask_name;
                this.CurrentJob.GcodeName = status.gcode_file;
                this.CurrentJob.State = JobState.Started;

                setTimeout (() => this.emit (JobEvent.JobGetProject, this.CurrentJob), 2000); // Don't download the project immediately to give the printer time to store it fully.
                this._options.Logger?.Log(`[JobManager.HandleStatus] Created new job with name "${this.CurrentJob.Name}" and gcode file "${this.CurrentJob.GcodeName}".`);
            }

            this.emit (JobEvent.JobUpdated, this.CurrentJob);
        }

        if (this.CurrentJob !== null && (status.gcode_state === GCodeState.Failed || status.gcode_state === GCodeState.Finish))
        {
            this.CurrentJob.StopTime = new Date();
            this.CurrentJob.State = status.gcode_state === GCodeState.Failed ? JobState.Failed : JobState.Finished;
            this.emit (JobEvent.JobUpdated, this.CurrentJob); // NOTE: This will hopefully trigger a database update. TODO: Would it be better to explicitly call the database from here when creating, updating or stopping jobs? 
            this._options.Logger?.Log(`[JobManager.HandleStatus] Job "${this.CurrentJob?.Name}" has ${this.CurrentJob?.State === JobState.Finished ? "finished" : "failed"}.`);

            this.CancelCurrentJob();
        }
    }

    public async HandleProjectFile(projectFile : ProjectFile)
    {
        if (this.CurrentJob !== null && this.CurrentJob.Name !== projectFile.subtask_name)
        {
            // The current job doesn't match the running job. What to do?
            this._options.Logger?.Log(`[JobManager.HandleProjectFile] Current job name "${this.CurrentJob.Name}" does not match the running job name "${projectFile.subtask_name}". Cancelling current job.`);
            this.CancelCurrentJob();
        }

        // Check if we have an unfinished job in the database:
        this.CurrentJob = await this._options.Database?.GetLastPendingJob() ?? null;
        if (this.CurrentJob !== null)
        {
            if (   this.CurrentJob.Name      !== projectFile.subtask_name
                || this.CurrentJob.GcodeName !== projectFile.file
                // TODO: Could this return false positives?
            )
            {
                // It is NOT the same job as we think that we are starting now, stop the job that is listed as pending the database.
                this._options.Logger?.Log(`[JobManager.HandleProjectFile] The last pending job in the database does not match the running job. Cancelling current job.`);
                this.CancelCurrentJob(); // NOTE: This clears this.CurrentJob, so we will create a new one below.
            }
        }


        if (this.CurrentJob === null)
        {
            // There was no pending job in ther database, create a new one
            this.CurrentJob = new Job();
            this.CurrentJob.StartTime = new Date();
            this.CurrentJob.Name = projectFile.subtask_name;
            this.CurrentJob.GcodeName = projectFile.file;
            this.CurrentJob.State = JobState.Started;

            this.CurrentJob.AmsMapping = projectFile.ams_mapping2;

            setTimeout (() => this.emit (JobEvent.JobGetProject, this.CurrentJob), 2000); // Don't download the project immediately to give the printer time to store it fully.
            this._options.Logger?.Log(`[JobManager.HandleProjectFile] Created new job with name "${this.CurrentJob.Name}" and gcode file "${this.CurrentJob.GcodeName}".`);
        }

        this.emit (JobEvent.JobUpdated, this.CurrentJob);
    }

    public HandleProjectLoaded(project : Project, job : Job)
    {
        if (this.CurrentJob === null)
        {
            return;
        }
        this.CurrentJob.Project = project; // TODO: Should probably verify that the given job is the same as the Current job.
        this._options.Logger?.Log(`[JobManager.HandleProjectLoaded] Project loaded for job "${this.CurrentJob.Name}".`);
        
        this.emit (JobEvent.JobUpdated, this.CurrentJob);
    }

    public async GetJobHistory()
    {
        return await this._options.Database?.GetJobHistory() ?? null;
    }

    public async GetJobById(id : string) : Promise<Job | null>
    {
        return await this._options.Database?.GetJobById(id) ?? null;
    }

    public async SaveJobComment(jobId: string, newComment: string)
    {
        let job = await this.GetJobById (jobId);
        if (job === null)
        {
            return;
        }
        job.Comment = newComment;
        await this._options.Database?.UpdateJob(job);
    }
    
    public async SaveJobRecipient(jobId: string, newRecipient: string)
    {
        let job = await this.GetJobById (jobId);
        if (job === null)
        {
            return;
        }
        job.Recipient = newRecipient;
        await this._options.Database?.UpdateJob(job);
    }
    

    public HandleChange(change : Change)
    {
        // console.log("A1"); // TODO: How do we set the current job if the server was started while a job was in progress?
        // if (this._currentJob === null &&
        //     (
        //            (change.path === "status.gcode_start_time")
        //         || (change.path === "status.gcode_file" && change.newValue !== "" )
        //         || (change.path === "status.gcode_state" && change.newValue === GCodeState.Running &&
        //                 (      change.oldValue === GCodeState.Idle
        //                     || change.oldValue === GCodeState.Failed
        //                     || change.oldValue === GCodeState.Finish
        //                 )
        //             )
        //     )
        // )
        // {
        //     console.log("Apa");
        //     this._currentJob = new Job();
        //     this.emit(JobEvent.JobGetProject, this._currentJob);
        // }
        // if (this._currentJob === null)
        // {
        //     return;
        // }

        // // Update current job:
        // var noChange = false;
        // switch (change.path)
        // {
        //     case "status.gcode_start_time": 
        //         this._currentJob.startTime = new Date();
        //         this._currentJob.startTime.setTime (Number(change.newValue));
        //     break;
            
        //     case "status.gcode_file":
        //         this._currentJob.gcodeName = change.newValue !== "" ? change.newValue : this._currentJob.gcodeName;
        //     break; 
            
        //     case "status.gcode_state":
        //         this._currentJob.state = change.newValue;
        //     break; 
            
        //     case "status.subtask_name":
        //         this._currentJob.name = change.newValue;
        //     break;

        //     default:
        //         noChange = true;
        //     break;
        // }

        // if (noChange === true)
        // {
        //     return;
        // }

        // if (   this._currentJob.state === GCodeState.Finish
        //     || this._currentJob.state === GCodeState.Idle
        // )
        // {
        //     this.emit (JobEvent.JobCompleted, this._currentJob);
        //     this._currentJob = null;
        //     return;
        // }

        // if (this._currentJob.state === GCodeState.Failed)
        // {
        //     this.emit (JobEvent.JobFailed, this._currentJob);
        //     this._currentJob = null;
        //     return;
        // }

        // this.emit (JobEvent.JobUpdated, this._currentJob);
    }
}
