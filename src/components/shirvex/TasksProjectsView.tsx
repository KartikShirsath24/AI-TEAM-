import { useState, type FormEvent } from 'react';
import { CheckCircle2, Play, Plus, RotateCcw, AlertTriangle } from 'lucide-react';
import type {
  ShirvexAgent,
  ShirvexAgentId,
  ShirvexProject,
  ShirvexTask,
  TaskPriority,
  TaskStatus,
} from '../../types/shirvex';
import { canRetryTask } from '../../utils/shirvexLogic';

interface TasksProjectsViewProps {
  agents: ShirvexAgent[];
  projects: ShirvexProject[];
  tasks: ShirvexTask[];
  busyTaskId: string | null;
  onExecuteTask: (taskId: string) => Promise<void>;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onCreateTask: (draft: {
    title: string;
    description: string;
    assignedAgentId: ShirvexAgentId;
    priority: TaskPriority;
    dueDate: string;
    projectId: string;
  }) => void;
}

const STATUS_FILTERS: Array<{ value: TaskStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'review', label: 'Review' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'escalated', label: 'Escalated' },
];

export function TasksProjectsView({
  agents,
  projects,
  tasks,
  busyTaskId,
  onExecuteTask,
  onUpdateTaskStatus,
  onCreateTask,
}: TasksProjectsViewProps) {
  const [filterStatus, setFilterStatus] = useState<TaskStatus | 'all'>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(tasks[0]?.id ?? null);
  const [showAdd, setShowAdd] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedAgentId, setAssignedAgentId] = useState<ShirvexAgentId>('cto');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });

  const filteredTasks = tasks.filter((t) =>
    filterStatus === 'all' ? true : t.status === filterStatus,
  );
  const selectedTask =
    filteredTasks.find((t) => t.id === selectedTaskId) ?? filteredTasks[0] ?? null;

  const latestProject = projects[0];
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id;

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreateTask({
      title: title.trim(),
      description: description.trim(),
      assignedAgentId,
      priority,
      dueDate,
      projectId: latestProject?.id ?? 'internal-ops',
    });
    setTitle('');
    setDescription('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      {/* 11-Step Workflow Execution Timeline */}
      {latestProject && (
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Latest Orchestrated Project · {latestProject.status}
              </div>
              <h2 className="mt-1 text-base font-semibold text-slate-900">
                {latestProject.title}
              </h2>
              <p className="mt-1 text-xs text-slate-600 max-w-3xl">
                {latestProject.executiveSummary}
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {latestProject.workflowSteps.length} workflow steps
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {latestProject.workflowSteps.slice(0, 11).map((step) => (
              <div key={step.stepNumber} className="border border-slate-200 rounded-md p-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono tabular-nums font-medium text-slate-500">
                    Step {step.stepNumber}
                  </span>
                  <span className="text-slate-600 capitalize">
                    {step.agentId === 'founder' ? 'Founder' : agentName(step.agentId)}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-900">
                  {step.title}
                </div>
                <p className="mt-1 text-[11px] text-slate-600 line-clamp-2">
                  {step.summary}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Shared Task Management Table + Inspector */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilterStatus(f.value)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filterStatus === f.value
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Task</span>
            </button>
          </div>

          {showAdd && (
            <form onSubmit={handleAdd} className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task title..."
                  required
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                />
                <select
                  value={assignedAgentId}
                  onChange={(e) => setAssignedAgentId(e.target.value as ShirvexAgentId)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.department})
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Deliverable details and acceptance criteria..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="low">Low priority</option>
                    <option value="medium">Medium priority</option>
                    <option value="high">High priority</option>
                    <option value="critical">Critical priority</option>
                  </select>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAdd(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
                  >
                    Create Task
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-3">Owner</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Due</th>
                  <th className="py-3 px-4 text-right">Retries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center text-slate-500">
                      No tasks match this view. Launch an objective from Overview or click New Task.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const isSelected = selectedTask?.id === task.id;
                    return (
                      <tr
                        key={task.id}
                        onClick={() => setSelectedTaskId(task.id)}
                        className={`cursor-pointer ${isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{task.title}</div>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {task.priority} priority
                            {task.requiresApproval ? ' · approval required' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                          {agentName(task.assignedAgentId)}
                        </td>
                        <td className="py-3 px-3 capitalize text-slate-700 whitespace-nowrap">
                          {task.status.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {task.dueDate}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {task.retryCount}/{task.maxRetries}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Task Detail Inspector */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5">
          {selectedTask ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-medium text-slate-500 capitalize">
                  {selectedTask.status.replace('_', ' ')} · {selectedTask.priority} priority
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-900">
                  {selectedTask.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {selectedTask.description || 'No additional description.'}
                </p>
                <div className="mt-2 text-[11px] text-slate-500">
                  Owner: <span className="text-slate-800 font-medium">{agentName(selectedTask.assignedAgentId)}</span> · Reviewer: <span className="text-slate-800 font-medium">{agentName(selectedTask.reviewerAgentId)}</span>
                </div>
              </div>

              {selectedTask.lastError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  Last error: {selectedTask.lastError}
                </div>
              )}

              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">
                  Deliverable Output
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 whitespace-pre-wrap max-h-[220px] overflow-y-auto">
                  {selectedTask.deliverable || 'Not executed yet. Click Execute with Agent below.'}
                </div>
              </div>

              {selectedTask.qaNotes && (
                <div>
                  <div className="text-[11px] font-medium text-slate-500 mb-1">
                    Peer QA Review Notes
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {selectedTask.qaNotes}
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                {selectedTask.status !== 'completed' && (
                  <button
                    type="button"
                    disabled={busyTaskId === selectedTask.id}
                    onClick={() => void onExecuteTask(selectedTask.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {canRetryTask(selectedTask) ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {busyTaskId === selectedTask.id
                        ? 'Running...'
                        : canRetryTask(selectedTask)
                          ? 'Retry Task'
                          : 'Execute with Agent'}
                    </span>
                  </button>
                )}
                {selectedTask.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => onUpdateTaskStatus(selectedTask.id, 'completed')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Done
                  </button>
                )}
                {selectedTask.status !== 'escalated' && selectedTask.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => onUpdateTaskStatus(selectedTask.id, 'escalated')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 border border-amber-300 rounded-md hover:bg-amber-50 whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Escalate
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-xs font-medium text-slate-700">Select a task to inspect</p>
              <p className="mt-1 text-xs text-slate-500">
                View deliverables, QA notes, retries, and run autonomous execution.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
