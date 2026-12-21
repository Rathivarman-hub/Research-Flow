import mongoose from 'mongoose';
import Project from '../models/Project.js';

const getEntityId = (entity) => {
  if (!entity) return null;
  return entity._id ? entity._id.toString() : entity.toString();
};

const isProjectMember = (project, userId) => {
  if (!project || !userId) return false;
  const uid = userId.toString();
  const ownerId = getEntityId(project.owner);
  if (ownerId && ownerId === uid) return true;
  if (!Array.isArray(project.teamMembers)) return false;
  return project.teamMembers.some((member) => getEntityId(member) === uid);
};

const requireProjectAccess = async (req, res, next) => {
  try {
    const projectId = req.params.projectId || req.params.id;
    if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({ success: false, message: 'Invalid project ID' });
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    if (!isProjectMember(project, req.user?._id)) {
      return res.status(403).json({ success: false, message: 'Not authorized to access this project' });
    }

    req.project = project;
    return next();
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export { isProjectMember, requireProjectAccess };
