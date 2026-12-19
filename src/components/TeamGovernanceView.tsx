import { useEffect, useState } from 'react';
import {
  Shield,
  History,
  Link2,
  Copy,
  Check,
  FileText,
  SlidersHorizontal,
  Save,
  CheckCircle2,
  UserPlus,
  Trash2,
} from 'lucide-react';
import {
  ALL_FEATURE_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  FEATURE_PERMISSION_CATALOG,
  getEffectivePermissions,
  type AuditLogEntry,
  type ClientAssessment,
  type EmailRoleAssignment,
  type FeaturePermission,
  type MemberStatus,
  type TeamMember,
  type TeamMemberCV,
  type TeamRole,
} from '../types/ekasa';
import { AssessmentRepository } from '../services/AssessmentRepository';

const SUITE_PORTAL_STORAGE_KEY = 'ekasa_parent_portal_url';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

interface TeamGovernanceViewProps {
  currentUser: TeamMember;
  activeAssessment: ClientAssessment | null;
  onMemberUpdated?: () => Promise<void>;
}

export function TeamGovernanceView({
  currentUser,
  activeAssessment,
  onMemberUpdated,
}: TeamGovernanceViewProps) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [emailAssignments, setEmailAssignments] = useState<EmailRoleAssignment[]>([]);
  const [assignEmailInput, setAssignEmailInput] = useState('');
  const [assignNameInput, setAssignNameInput] = useState('');
  const [assignRoleInput, setAssignRoleInput] = useState<TeamRole>('counsellor');
  const [assigningEmail, setAssigningEmail] = useState(false);
  const [assignFeedback, setAssignFeedback] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [inspectedCv, setInspectedCv] = useState<{ member: TeamMember; cv: TeamMemberCV | null } | null>(null);
  const [selectedPermissionUid, setSelectedPermissionUid] = useState<string | null>(null);
  const [draftPermissions, setDraftPermissions] = useState<FeaturePermission[]>([]);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [permissionFeedback, setPermissionFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parentPortalUrl, setParentPortalUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(SUITE_PORTAL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [portalSaved, setPortalSaved] = useState(false);
  const [copiedHandoff, setCopiedHandoff] = useState(false);

  const isSuperAdmin = currentUser.role === 'super_admin';
  const isAdmin =
    currentUser.role === 'admin' ||
    isSuperAdmin ||
    getEffectivePermissions(currentUser).has('team_admin_panel');

  const loadMembers = async () => {
    if (!isAdmin) return;
    setLoadingMembers(true);
    try {
      const [list, assignments] = await Promise.all([
        AssessmentRepository.listTeamMembers(),
        AssessmentRepository.listEmailAssignments(),
      ]);
      setMembers(list);
      setEmailAssignments(assignments.filter((a) => a.status === 'pending_signup'));
      setSelectedPermissionUid((prev) => {
        if (prev && list.some((m) => m.uid === prev)) return prev;
        const firstEditable = list.find((m) => m.role !== 'super_admin') || list[0];
        if (firstEditable) {
          setDraftPermissions(Array.from(getEffectivePermissions(firstEditable)));
          return firstEditable.uid;
        }
        return null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load company team directory.');
    } finally {
      setLoadingMembers(false);
    }
  };

  useEffect(() => {
    void loadMembers();
  }, [isAdmin]);

  const handleAssignEmailAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setAssignFeedback(null);
    if (!isSuperAdmin && (assignRoleInput === 'admin' || assignRoleInput === 'super_admin')) {
      setError('Only Super Admin can assign Admin or Super Admin roles.');
      return;
    }
    setAssigningEmail(true);
    try {
      const result = await AssessmentRepository.assignPortalEmailAccess({
        email: assignEmailInput,
        displayName: assignNameInput,
        role: assignRoleInput,
        actor: currentUser,
      });
      setAssignFeedback(result.message);
      setAssignEmailInput('');
      setAssignNameInput('');
      await loadMembers();
      if (onMemberUpdated) {
        await onMemberUpdated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign email access.');
    } finally {
      setAssigningEmail(false);
    }
  };

  const handleRemoveEmailAssignment = async (emailId: string) => {
    setError(null);
    setAssignFeedback(null);
    try {
      await AssessmentRepository.removeEmailAssignment(emailId);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove pre-assigned email.');
    }
  };

  useEffect(() => {
    if (!activeAssessment) {
      setAuditLogs([]);
      return;
    }
    setLoadingLogs(true);
    AssessmentRepository.listAuditLogs(activeAssessment.id)
      .then(setAuditLogs)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load audit trail.'))
      .finally(() => setLoadingLogs(false));
  }, [activeAssessment?.id]);

  const handleSelectPermissionProfile = (member: TeamMember) => {
    setSelectedPermissionUid(member.uid);
    setDraftPermissions(Array.from(getEffectivePermissions(member)));
    setPermissionFeedback(null);
    setError(null);
  };

  const handleTogglePermission = (perm: FeaturePermission) => {
    setPermissionFeedback(null);
    setDraftPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSavePermissions = async () => {
    const target = members.find((m) => m.uid === selectedPermissionUid);
    if (!target || !isSuperAdmin || target.role === 'super_admin') return;
    setError(null);
    setPermissionFeedback(null);
    setSavingPermissions(true);
    try {
      await AssessmentRepository.updateMemberPermissions(target.uid, draftPermissions);
      await loadMembers();
      if (onMemberUpdated) {
        await onMemberUpdated();
      }
      setPermissionFeedback(
        `Saved ${draftPermissions.length} active feature permission(s) for ${target.displayName} (${target.email}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile permissions.');
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleUpdateMember = async (
    targetUid: string,
    role: TeamRole,
    status: MemberStatus
  ) => {
    setError(null);
    setPermissionFeedback(null);
    if (!isSuperAdmin && (role === 'admin' || role === 'super_admin')) {
      setError('Only the Super Admin can assign or edit Admin / Super Admin seats.');
      return;
    }
    try {
      await AssessmentRepository.updateTeamMemberRoleAndStatus(targetUid, role, status);
      const updatedList = await AssessmentRepository.listTeamMembers();
      setMembers(updatedList);
      if (selectedPermissionUid === targetUid) {
        const refreshed = updatedList.find((m) => m.uid === targetUid);
        if (refreshed) {
          setDraftPermissions(Array.from(getEffectivePermissions(refreshed)));
        }
      }
      if (onMemberUpdated) {
        await onMemberUpdated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team permissions.');
    }
  };

  const handleInspectMemberCv = async (member: TeamMember) => {
    setError(null);
    try {
      const cv = await AssessmentRepository.getMemberCV(member.uid);
      setInspectedCv({ member, cv });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect CV.');
    }
  };

  const handleSavePortalUrl = () => {
    setError(null);
    const trimmed = parentPortalUrl.trim();
    if (trimmed && !isSafeHttpUrl(trimmed)) {
      setError('Enter a valid https:// URL for your parent EKASA Suite app.');
      return;
    }
    try {
      if (trimmed) {
        localStorage.setItem(SUITE_PORTAL_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(SUITE_PORTAL_STORAGE_KEY);
      }
      setPortalSaved(true);
      setTimeout(() => setPortalSaved(false), 2000);
    } catch {
      setError('Unable to save portal URL in browser storage.');
    }
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const handoffTemplateUrl = `${currentOrigin}/?view=batch_intake&sourcePlan=ekasa_suite&clientName=Client+Name&birthDate=2006-03-01&birthTime=12:52&birthPlace=Jaipur%2C+India`;

  const handleCopyHandoffUrl = async () => {
    await navigator.clipboard.writeText(handoffTemplateUrl);
    setCopiedHandoff(true);
    setTimeout(() => setCopiedHandoff(false), 2200);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          {isSuperAdmin ? 'Super Admin & Role Governance Portal' : 'Admin Team Governance & EKASA Suite'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage company Google Sign-In seats (Super Admin, Admin, Employee, IT Processor, Counsellor, Client), inspect CVs, and align EKASA plans.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
          {error}
        </div>
      )}

      {assignFeedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{assignFeedback}</span>
        </div>
      )}

      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#1E3A5F]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Assign Portal Access by Email
              </h2>
              <p className="text-xs text-slate-500">
                Assign any Google email directly to a portal role. Registered accounts activate immediately; new accounts activate automatically on first Log In / Sign Up.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleAssignEmailAccess(e)}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={assignEmailInput}
                onChange={(e) => setAssignEmailInput(e.target.value)}
                placeholder="colleague@gmail.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Name (Optional)
              </label>
              <input
                type="text"
                value={assignNameInput}
                onChange={(e) => setAssignNameInput(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Portal Role
              </label>
              <select
                value={assignRoleInput}
                onChange={(e) => setAssignRoleInput(e.target.value as TeamRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="employee">Employee (Onboarding &amp; Payment)</option>
                <option value="it_processor">IT Processor (Analysis &amp; Reports)</option>
                <option value="counsellor">Counsellor (Meet &amp; Delivery)</option>
                <option value="client">Client (Intake Only)</option>
                {isSuperAdmin && <option value="admin">Admin</option>}
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={assigningEmail}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>{assigningEmail ? 'Saving...' : 'Assign Email'}</span>
              </button>
            </div>
          </form>

          {emailAssignments.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Pre-Assigned Emails Awaiting First Sign-In ({emailAssignments.length})
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                {emailAssignments.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/50"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium text-slate-900">{item.email}</span>
                      {item.displayName && (
                        <span className="text-slate-500">({item.displayName})</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-800 font-medium">
                        {item.role.replace('_', ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveEmailAssignment(item.id)}
                        className="inline-flex items-center gap-1 text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Team Directory */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#1E3A5F]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Arch Point Wellness Team &amp; Client Directory
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Signed in as <strong className="text-slate-800">{currentUser.role.replace('_', ' ')}</strong>
          </span>
        </div>

        {!isAdmin ? (
          <div className="p-6 text-xs text-slate-600">
            Only Super Admins and Administrators can approve pending staff accounts or modify role assignments. Signed in as{' '}
            <strong>{currentUser.displayName}</strong> ({currentUser.email}).
          </div>
        ) : loadingMembers ? (
          <div className="p-6 text-xs text-slate-500">Loading directory from Firebase...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Member</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Role Assignment</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Permissions</th>
                  <th className="py-2.5 px-4">CV</th>
                  <th className="py-2.5 px-4 text-right">Governance Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {members.map((m) => {
                  const targetIsAdminTier = m.role === 'admin' || m.role === 'super_admin';
                  const disableRoleDropdown =
                    m.uid === currentUser.uid || (!isSuperAdmin && targetIsAdminTier);
                  const effectiveCount = getEffectivePermissions(m).size;
                  const isPermSelected = m.uid === selectedPermissionUid;
                  return (
                    <tr key={m.uid} className={isPermSelected ? 'bg-slate-50/90' : undefined}>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{m.displayName}</div>
                        {m.designation && (
                          <div className="text-[11px] text-slate-500">{m.designation}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 font-mono">{m.email}</td>
                      <td className="py-2.5 px-4">
                        <select
                          disabled={disableRoleDropdown}
                          value={m.role}
                          onChange={(e) =>
                            void handleUpdateMember(m.uid, e.target.value as TeamRole, m.status)
                          }
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white disabled:opacity-60"
                        >
                          <option value="employee">Employee (Onboarding &amp; Payment)</option>
                          <option value="it_processor">IT Processor (Analysis &amp; Reports)</option>
                          <option value="counsellor">Counsellor (Meet &amp; Delivery)</option>
                          <option value="client">Client (Intake Only)</option>
                          {(isSuperAdmin || m.role === 'admin') && (
                            <option value="admin">Admin</option>
                          )}
                          {(isSuperAdmin || m.role === 'super_admin') && (
                            <option value="super_admin">Super Admin</option>
                          )}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        <span
                          className={
                            m.status === 'active'
                              ? 'text-emerald-700'
                              : m.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <button
                          type="button"
                          onClick={() => handleSelectPermissionProfile(m)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap ${
                            isPermSelected
                              ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                              : 'bg-white text-[#1E3A5F] border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>
                            {m.role === 'super_admin'
                              ? 'All Features'
                              : `${effectiveCount}/${ALL_FEATURE_PERMISSIONS.length} Features`}
                          </span>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <button
                          type="button"
                          onClick={() => void handleInspectMemberCv(m)}
                          className="inline-flex items-center gap-1 text-[#1E3A5F] hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{m.cvFileName ? 'View CV' : 'Check CV'}</span>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {m.uid !== currentUser.uid && (isSuperAdmin || !targetIsAdminTier) && (
                          <div className="inline-flex items-center gap-2">
                            {m.status !== 'active' && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateMember(m.uid, m.role, 'active')}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                              >
                                Approve Seat
                              </button>
                            )}
                            {m.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateMember(m.uid, m.role, 'suspended')}
                                className="px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                              >
                                Suspend
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Super Admin Feature Permission Allocator */}
      {isAdmin && (() => {
        const selectedMember = members.find((m) => m.uid === selectedPermissionUid) || null;
        if (!selectedMember) return null;
        const targetIsSuperAdmin = selectedMember.role === 'super_admin';
        const canEditThisProfile = isSuperAdmin && !targetIsSuperAdmin;

        return (
          <div className="bg-white border border-slate-200 rounded-lg">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#1E3A5F]" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Allocate Profile Feature Permissions — {selectedMember.displayName}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {selectedMember.email} · Role: {selectedMember.role.replace('_', ' ')} · Status: {selectedMember.status}
                </p>
              </div>

              {canEditThisProfile && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPermissions([...ALL_FEATURE_PERMISSIONS]);
                      setPermissionFeedback(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPermissions([...DEFAULT_ROLE_PERMISSIONS[selectedMember.role]]);
                      setPermissionFeedback(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                  >
                    Role Defaults
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPermissions([]);
                      setPermissionFeedback(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>

            <div className="p-5 space-y-4">
              {permissionFeedback && (
                <div className="p-3 bg-teal-50 border border-teal-200 rounded-md text-xs text-teal-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{permissionFeedback}</span>
                </div>
              )}

              {targetIsSuperAdmin && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700">
                  <strong>Super Admin Full Access:</strong> Super Admin permanently retains unrestricted access to every module, setting, and portal across Arch Point Wellness Pvt. Ltd.
                </div>
              )}

              {!isSuperAdmin && !targetIsSuperAdmin && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800">
                  View-only permissions snapshot. Only a <strong>Super Admin</strong> can check, uncheck, and save custom feature allocations.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {FEATURE_PERMISSION_CATALOG.map((feature) => {
                  const isChecked = targetIsSuperAdmin || draftPermissions.includes(feature.key);
                  return (
                    <label
                      key={feature.key}
                      className={`flex items-start gap-3 p-3.5 border rounded-md transition-colors ${
                        isChecked
                          ? 'border-[#1E3A5F] bg-slate-50/80'
                          : 'border-slate-200 bg-white'
                      } ${canEditThisProfile ? 'cursor-pointer hover:border-slate-400' : 'opacity-80 cursor-default'}`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!canEditThisProfile}
                        onChange={() => handleTogglePermission(feature.key)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {feature.label}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded shrink-0">
                            {feature.moduleGroup}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                          {feature.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>

              {canEditThisProfile && (
                <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200">
                  <span className="text-xs text-slate-500 font-mono">
                    {draftPermissions.length} of {ALL_FEATURE_PERMISSIONS.length} features checked for {selectedMember.displayName}
                  </span>
                  <button
                    type="button"
                    disabled={savingPermissions}
                    onClick={() => void handleSavePermissions()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingPermissions ? 'Saving Permissions...' : 'Save Permissions'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Inspected CV Drawer */}
      {inspectedCv && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                CV Record — {inspectedCv.member.displayName} ({inspectedCv.member.role})
              </h3>
              <p className="text-xs text-slate-500">
                {inspectedCv.member.qualifications || 'No qualifications recorded'} · Phone:{' '}
                {inspectedCv.member.phone || 'Not listed'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedCv(null)}
              className="text-xs text-slate-600 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          {inspectedCv.cv ? (
            <pre className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded p-3 whitespace-pre-wrap max-h-60 overflow-y-auto">
              {inspectedCv.cv.summaryText}
            </pre>
          ) : (
            <p className="text-xs text-slate-500">
              This team member has not uploaded a CV record yet.
            </p>
          )}
        </div>
      )}

      {/* EKASA Ecosystem & Plan Link */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#1E3A5F]" />
            <h2 className="text-sm font-semibold text-slate-900">
              EKASA Suite Plan Alignment (Flower · Dost · Global)
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-500">Plan Tier: EKASA Global</span>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/50">
              <div className="font-semibold text-slate-900">Plan 01 · EKASA Flower</div>
              <p className="text-slate-600 mt-1">
                Core EKASA suite foundation app. Links upward into EKASA Global for full multi-modal 10-section reports.
              </p>
            </div>
            <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/50">
              <div className="font-semibold text-slate-900">Plan 02 · EKASA Dost</div>
              <p className="text-slate-600 mt-1">
                Companion advisory tier passing client birth details directly via URL handoff parameters.
              </p>
            </div>
            <div className="p-3.5 border border-[#1E3A5F] rounded-md bg-slate-50">
              <div className="font-semibold text-[#1E3A5F]">Plan 03 · EKASA Global (Active)</div>
              <p className="text-slate-700 mt-1">
                Full role-based Arch Point Wellness platform: Client Portal, Employee Desk, IT Workbench, Counselling Meet &amp; Gmail delivery.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Parent EKASA App URL (Shared App URL of your existing EKASA project)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={parentPortalUrl}
                  onChange={(e) => setParentPortalUrl(e.target.value)}
                  placeholder="https://ais-pre-....run.app"
                  className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={handleSavePortalUrl}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap"
                >
                  {portalSaved ? 'Saved' : 'Save Link'}
                </button>
                {isSafeHttpUrl(parentPortalUrl.trim()) && (
                  <a
                    href={parentPortalUrl.trim()}
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Open Parent App
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Deep-Link Handoff URL (Paste into EKASA Flower / EKASA Dost)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={handoffTemplateUrl}
                  className="flex-1 px-3 py-1.5 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyHandoffUrl()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  {copiedHandoff ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHandoff ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1E3A5F]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Dossier Audit Trail
            </h2>
          </div>
          {activeAssessment && (
            <span className="text-xs font-mono text-slate-500">
              {activeAssessment.clientCode} · {activeAssessment.clientName}
            </span>
          )}
        </div>

        {!activeAssessment ? (
          <div className="p-6 text-xs text-slate-600">
            Select a client dossier from Client Dossiers to inspect its onboarding, verification, and counselling history.
          </div>
        ) : loadingLogs ? (
          <div className="p-6 text-xs text-slate-500">Loading audit events...</div>
        ) : auditLogs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No audit events recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {auditLogs.map((log, idx) => (
              <div
                key={log.id || idx}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-800">{log.action}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-700">{log.detail}</span>
                </div>
                <div className="text-slate-500 shrink-0">Actor: {log.actorName}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
