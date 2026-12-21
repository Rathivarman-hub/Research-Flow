import React, { useEffect, useState } from 'react';
import { learningAPI } from '../services/api';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowLeft,
  Award,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import {
  Row,
  Col,
  Card,
  Button,
  Badge,
  ProgressBar,
  Spinner,
  Alert,
  Form,
} from 'react-bootstrap';

const CATEGORIES = ['All', 'Documentation', 'Testing', 'Git', 'Collaboration', 'Reproducibility'];

const DIFFICULTY_BADGE = {
  Beginner: 'success',
  Intermediate: 'warning',
  Advanced: 'danger',
};

export default function LearningModules() {
  const [modules, setModules] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [summary, setSummary] = useState({ totalModules: 0, completedCount: 0, completionPercent: 0 });
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Detail view state
  const [activeModule, setActiveModule] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);

  // Quiz state
  const [answers, setAnswers] = useState([]);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState(null);

  const loadModules = async () => {
    setError('');
    try {
      const res = await learningAPI.getModules();
      if (res.data.success) {
        setModules(res.data.data.modules || []);
        setRecommendations(res.data.data.recommendations || []);
        setSummary(
          res.data.data.summary || {
            totalModules: 0,
            completedCount: 0,
            completionPercent: 0,
          }
        );
      } else {
        setError(res.data.message || 'Failed to load learning modules.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load learning modules.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModules();
  }, []);

  const openModule = async (moduleId) => {
    setError('');
    setSuccessMsg('');
    setQuizResult(null);
    setDetailLoading(true);
    try {
      const res = await learningAPI.getModule(moduleId);
      if (res.data.success) {
        const mod = res.data.data;
        setActiveModule(mod);
        setAnswers(new Array((mod.quiz || []).length).fill(null));
      } else {
        setError(res.data.message || 'Could not load module details.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load module details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleBackToList = () => {
    setActiveModule(null);
    setQuizResult(null);
    setSuccessMsg('');
    setError('');
    loadModules();
  };

  const handleMarkComplete = async () => {
    if (!activeModule) return;
    setError('');
    setSuccessMsg('');
    setMarkingComplete(true);
    try {
      const res = await learningAPI.markComplete(activeModule._id);
      if (res.data.success) {
        setActiveModule((prev) =>
          prev ? { ...prev, progress: res.data.data.progress } : prev
        );
        setSuccessMsg(res.data.message || 'Module marked as completed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark module complete.');
    } finally {
      setMarkingComplete(false);
    }
  };

  const handleSelectOption = (questionIndex, optionIndex) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[questionIndex] = optionIndex;
      return next;
    });
  };

  const handleSubmitQuiz = async (e) => {
    e.preventDefault();
    if (!activeModule) return;

    if (answers.some((a) => a === null || a === undefined)) {
      setError('Please answer every question before submitting.');
      return;
    }

    setError('');
    setSuccessMsg('');
    setSubmittingQuiz(true);
    try {
      const res = await learningAPI.submitQuiz(activeModule._id, answers);
      if (res.data.success) {
        setQuizResult(res.data.data);
        setActiveModule((prev) =>
          prev ? { ...prev, progress: res.data.data.progress } : prev
        );
        setSuccessMsg(res.data.message || 'Quiz graded successfully.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit quiz.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  if (loading) {
    return (
      <div className="d-flex align-items-center justify-content-center" style={{ minHeight: '75vh' }}>
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }

  // Detail View
  if (activeModule || detailLoading) {
    return (
      <div className="fade-in-slide p-4 workspace-page learning-page">
        <Button
          variant="outline-secondary"
          size="sm"
          className="mb-3 d-inline-flex align-items-center gap-2"
          onClick={handleBackToList}
        >
          <ArrowLeft size={16} />
          <span>Back to Learning Modules</span>
        </Button>

        {error && (
          <Alert variant="danger" dismissible onClose={() => setError('')} className="mb-3">
            {error}
          </Alert>
        )}
        {successMsg && (
          <Alert variant="success" dismissible onClose={() => setSuccessMsg('')} className="mb-3">
            {successMsg}
          </Alert>
        )}

        {detailLoading || !activeModule ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="primary" />
          </div>
        ) : (
          <>
            <Card className="glass-card border-0 p-4 shadow-sm mb-4">
              <div className="d-flex justify-content-between align-items-start flex-wrap gap-3">
                <div>
                  <div className="d-flex align-items-center flex-wrap gap-2 mb-2">
                    <Badge bg="primary-subtle" className="text-primary-emphasis">
                      {activeModule.category}
                    </Badge>
                    <Badge bg={DIFFICULTY_BADGE[activeModule.difficulty] || 'secondary'}>
                      {activeModule.difficulty}
                    </Badge>
                    <span className="text-muted small d-inline-flex align-items-center gap-1">
                      <Clock size={14} /> {activeModule.estimatedMinutes} min
                    </span>
                    {activeModule.progress?.completed && (
                      <Badge bg="success" className="d-inline-flex align-items-center gap-1">
                        <CheckCircle2 size={12} /> Completed
                      </Badge>
                    )}
                    {typeof activeModule.progress?.quizScore === 'number' && (
                      <Badge bg="info-subtle" className="text-info-emphasis">
                        Best Quiz: {activeModule.progress.quizScore}%
                      </Badge>
                    )}
                  </div>
                  <h2 className="font-display fw-bold mb-2">{activeModule.title}</h2>
                  <p className="text-muted mb-0">{activeModule.summary}</p>
                </div>

                <div>
                  <Button
                    variant={activeModule.progress?.completed ? 'success' : 'primary'}
                    disabled={markingComplete || activeModule.progress?.completed}
                    onClick={handleMarkComplete}
                    className="d-inline-flex align-items-center gap-2"
                  >
                    {markingComplete ? (
                      <Spinner size="sm" animation="border" />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                    <span>
                      {activeModule.progress?.completed ? 'Completed' : 'Mark as Completed'}
                    </span>
                  </Button>
                </div>
              </div>
            </Card>

            {/* Lesson Sections */}
            <div className="d-flex flex-column gap-3 mb-4">
              {(activeModule.sections || []).map((section, idx) => (
                <Card key={idx} className="glass-card border-0 p-4 shadow-sm">
                  <h5 className="font-display fw-bold mb-2">
                    {idx + 1}. {section.heading}
                  </h5>
                  <p className="mb-3" style={{ lineHeight: 1.65 }}>
                    {section.content}
                  </p>
                  {section.codeSnippet && (
                    <pre
                      className="p-3 rounded border mb-0"
                      style={{
                        backgroundColor: '#0f172a',
                        color: '#e2e8f0',
                        overflowX: 'auto',
                        fontSize: '13px',
                      }}
                    >
                      <code>{section.codeSnippet}</code>
                    </pre>
                  )}
                </Card>
              ))}
            </div>

            {/* Quiz Section */}
            {Array.isArray(activeModule.quiz) && activeModule.quiz.length > 0 && (
              <Card className="glass-card border-0 p-4 shadow-sm">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                  <h4 className="font-display fw-bold mb-0 d-flex align-items-center gap-2">
                    <HelpCircle size={20} className="text-primary" />
                    <span>Knowledge Check Quiz</span>
                  </h4>
                  <span className="text-muted small">
                    Passing score: 70% • Graded server-side
                  </span>
                </div>

                {quizResult && (
                  <Alert variant={quizResult.passed ? 'success' : 'warning'} className="mb-4">
                    <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                      <div>
                        <strong>
                          {quizResult.passed ? 'Passed!' : 'Keep practicing!'}
                        </strong>{' '}
                        You scored <strong>{quizResult.score}%</strong> ({quizResult.correctCount}/
                        {quizResult.totalQuestions} correct). Best score:{' '}
                        <strong>{quizResult.bestScore}%</strong>.
                      </div>
                      <Badge bg={quizResult.passed ? 'success' : 'warning'}>
                        {quizResult.score}%
                      </Badge>
                    </div>
                  </Alert>
                )}

                <Form onSubmit={handleSubmitQuiz}>
                  {activeModule.quiz.map((q, qIdx) => {
                    const resultItem = quizResult?.results?.find((r) => r.index === qIdx);
                    return (
                      <div key={qIdx} className="mb-4 pb-3 border-bottom">
                        <div className="fw-semibold mb-2">
                          Q{qIdx + 1}. {q.question}
                        </div>
                        <div className="d-flex flex-column gap-2">
                          {q.options.map((opt, oIdx) => {
                            const isSelected = answers[qIdx] === oIdx;
                            const isCorrectOpt = resultItem && resultItem.correctAnswer === oIdx;
                            const isWrongSelected =
                              resultItem && resultItem.selectedAnswer === oIdx && !resultItem.isCorrect;
                            return (
                              <Form.Check
                                key={oIdx}
                                type="radio"
                                id={`q-${qIdx}-opt-${oIdx}`}
                                name={`question-${qIdx}`}
                                checked={isSelected}
                                onChange={() => handleSelectOption(qIdx, oIdx)}
                                label={
                                  <span
                                    className={
                                      isCorrectOpt
                                        ? 'text-success fw-semibold'
                                        : isWrongSelected
                                          ? 'text-danger fw-semibold'
                                          : ''
                                    }
                                  >
                                    {opt}
                                    {isCorrectOpt && ' ✓'}
                                    {isWrongSelected && ' ✗'}
                                  </span>
                                }
                              />
                            );
                          })}
                        </div>
                        {resultItem && resultItem.explanation && (
                          <div className="mt-2 p-2 rounded bg-body-tertiary border small text-muted">
                            <strong>Explanation:</strong> {resultItem.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <Button
                    type="submit"
                    variant="primary"
                    disabled={submittingQuiz}
                    className="d-inline-flex align-items-center gap-2"
                  >
                    {submittingQuiz ? (
                      <Spinner size="sm" animation="border" />
                    ) : (
                      <Award size={16} />
                    )}
                    <span>{quizResult ? 'Retake Quiz' : 'Submit Quiz'}</span>
                  </Button>
                </Form>
              </Card>
            )}
          </>
        )}
      </div>
    );
  }

  // Catalog View
  const filteredModules =
    selectedCategory === 'All'
      ? modules
      : modules.filter((m) => m.category === selectedCategory);

  return (
    <div className="fade-in-slide p-4 workspace-page learning-page">
      <div className="page-heading d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
        <div>
          <h2 className="font-display fw-bold mb-1 d-flex align-items-center gap-2">
            <BookOpen size={24} className="text-primary" />
            <span>RSE Learning Modules</span>
          </h2>
          <p className="text-muted small mb-0">
            Interactive lessons and quizzes tailored to improve your project quality and reproducibility scores
          </p>
        </div>

        <Card className="border-0 shadow-sm px-3 py-2 glass-card" style={{ minWidth: '240px' }}>
          <div className="d-flex justify-content-between small fw-semibold mb-1">
            <span>Overall Progress</span>
            <span>
              {summary.completedCount}/{summary.totalModules} ({summary.completionPercent}%)
            </span>
          </div>
          <ProgressBar now={summary.completionPercent} variant="success" style={{ height: '8px' }} />
        </Card>
      </div>

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError('')} className="mb-4">
          {error}
        </Alert>
      )}

      {/* Personalized Recommendations */}
      {recommendations.length > 0 && (
        <Card className="glass-card border-0 p-4 shadow-sm mb-4">
          <h5 className="font-display fw-bold mb-3 d-flex align-items-center gap-2">
            <Sparkles size={18} className="text-warning" />
            <span>Recommended Based on Your Latest Assessments</span>
          </h5>
          <Row className="g-3">
            {recommendations.slice(0, 3).map((rec) => (
              <Col md={4} key={rec.moduleId}>
                <div className="border rounded p-3 h-100 d-flex flex-column justify-content-between bg-body-tertiary">
                  <div>
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                      <Badge bg="warning-subtle" className="text-warning-emphasis">
                        {rec.category}
                      </Badge>
                      {rec.completed && (
                        <Badge bg="success">Completed</Badge>
                      )}
                    </div>
                    <div className="fw-bold mb-1">{rec.title}</div>
                    <div className="text-muted small mb-2">
                      Projects: {rec.projects.join(', ')}
                    </div>
                    <ul className="small text-muted ps-3 mb-3">
                      {rec.reasons.slice(0, 2).map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    size="sm"
                    variant="outline-primary"
                    onClick={() => openModule(rec.moduleId)}
                  >
                    Open Module
                  </Button>
                </div>
              </Col>
            ))}
          </Row>
        </Card>
      )}

      {/* Category Filters */}
      <div className="d-flex flex-wrap gap-2 mb-4">
        {CATEGORIES.map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={selectedCategory === cat ? 'primary' : 'outline-secondary'}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </Button>
        ))}
      </div>

      {/* Modules Grid */}
      {filteredModules.length === 0 ? (
        <Card className="glass-card border-0 p-5 text-center shadow-sm">
          <AlertCircle size={32} className="text-muted mx-auto mb-2 opacity-50" />
          <h5 className="fw-bold mb-1">No Learning Modules Available</h5>
          <p className="text-muted small mb-0">
            {modules.length === 0
              ? 'Run the database seed script (npm run seed in server/) to populate learning modules.'
              : 'No modules match the selected category filter.'}
          </p>
        </Card>
      ) : (
        <Row className="g-4">
          {filteredModules.map((mod) => (
            <Col md={6} lg={4} key={mod._id}>
              <Card className="glass-card border-0 p-4 shadow-sm h-100 d-flex flex-column justify-content-between">
                <div>
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <Badge bg="primary-subtle" className="text-primary-emphasis">
                      {mod.category}
                    </Badge>
                    <Badge bg={DIFFICULTY_BADGE[mod.difficulty] || 'secondary'}>
                      {mod.difficulty}
                    </Badge>
                  </div>

                  <h5 className="font-display fw-bold mb-2">{mod.title}</h5>
                  <p className="text-muted small mb-3">{mod.summary}</p>

                  <div className="d-flex flex-wrap gap-3 text-muted small mb-3">
                    <span className="d-inline-flex align-items-center gap-1">
                      <Clock size={14} /> {mod.estimatedMinutes} min
                    </span>
                    <span>{mod.sectionCount} lessons</span>
                    <span>{mod.quizCount} quiz Qs</span>
                  </div>
                </div>

                <div>
                  <div className="d-flex justify-content-between align-items-center mb-3 small">
                    {mod.progress?.completed ? (
                      <Badge bg="success" className="d-inline-flex align-items-center gap-1">
                        <CheckCircle2 size={12} /> Completed
                      </Badge>
                    ) : (
                      <span className="text-muted">Not completed</span>
                    )}
                    {typeof mod.progress?.quizScore === 'number' && (
                      <span className="fw-semibold text-primary">
                        Quiz: {mod.progress.quizScore}%
                      </span>
                    )}
                  </div>

                  <Button
                    variant={mod.progress?.completed ? 'outline-success' : 'primary'}
                    className="w-100"
                    onClick={() => openModule(mod._id)}
                  >
                    {mod.progress?.completed ? 'Review Module' : 'Start Learning'}
                  </Button>
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
}
