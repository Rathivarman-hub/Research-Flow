const learningModules = [
  {
    slug: 'documentation-and-readme-standards',
    title: 'Documentation & README Standards',
    category: 'Documentation',
    difficulty: 'Beginner',
    estimatedMinutes: 15,
    order: 1,
    summary:
      'Write clear READMEs, setup instructions, license notices, and inline docstrings so collaborators and reviewers can run your research code quickly.',
    keywords: [
      'readme',
      'documentation',
      'docs',
      'license',
      'contributing',
      'changelog',
      'docstring',
      'api doc',
      'comment',
      'citation',
    ],
    sections: [
      {
        heading: 'Why Documentation Matters in Research Software',
        content:
          'Research code is read far more often than it is written—by reviewers, labmates, and your future self six months later. A clear README turns a folder of scripts into a reusable scholarly artifact.',
        codeSnippet: `# Project Title\nShort 1-2 sentence summary of what the software does.\n\n## Installation\ngit clone https://github.com/org/repo.git\ncd repo\npip install -r requirements.txt\n\n## Usage\npython src/train.py --config configs/default.yaml\n\n## Citation & License\nReleased under the MIT License.`,
      },
      {
        heading: 'Essential Supporting Files',
        content:
          'Beyond README.md, include a LICENSE file (e.g., MIT, Apache-2.0, BSD-3-Clause) so others know how they can reuse your code, a CONTRIBUTING.md for collaborators, and a CHANGELOG.md to track major releases.',
        codeSnippet: `project/\n├── README.md\n├── LICENSE\n├── CONTRIBUTING.md\n├── CHANGELOG.md\n└── docs/\n    └── architecture.md`,
      },
      {
        heading: 'Self-Documenting Functions & Docstrings',
        content:
          'Document public functions with concise docstrings stating purpose, parameter types, return values, and raised exceptions. Prefer explaining why a step exists over repeating what the code literally does.',
        codeSnippet: `def normalize_scores(values: list[float]) -> list[float]:\n    """Scale numeric scores to the [0, 1] range using min-max normalization.\n\n    Raises:\n        ValueError: If values is empty.\n    """\n    if not values:\n        raise ValueError("values must not be empty")\n    low, high = min(values), max(values)\n    if low == high:\n        return [0.0 for _ in values]\n    return [(v - low) / (high - low) for v in values]`,
      },
    ],
    quiz: [
      {
        question: 'Which section is most critical in a research repository README so reviewers can verify results?',
        options: [
          'Author biographies',
          'Reproducible installation and usage instructions',
          'A list of unrelated papers',
          'Color palette documentation',
        ],
        correctAnswer: 1,
        explanation:
          'Reviewers and collaborators first need exact installation steps and commands to execute your pipeline and verify results.',
      },
      {
        question: 'Why should a public research repository include a LICENSE file?',
        options: [
          'It speeds up Python execution',
          'It automatically generates unit tests',
          'It explicitly defines legal terms for reuse, modification, and distribution',
          'It hides source code from search engines',
        ],
        correctAnswer: 2,
        explanation:
          'Without a license, default copyright applies and others legally lack permission to reuse or modify your research code.',
      },
      {
        question: 'What makes an inline comment or docstring genuinely helpful?',
        options: [
          'Explaining why a non-obvious decision or invariant is required',
          'Repeating every line of code in English',
          'Listing every commit hash since project start',
          'Leaving placeholder TODOs with no context',
        ],
        correctAnswer: 0,
        explanation:
          'Good documentation captures intent, contracts, edge cases, and rationale rather than restating obvious syntax.',
      },
    ],
  },
  {
    slug: 'automated-testing-for-research',
    title: 'Automated Testing for Research Code',
    category: 'Testing',
    difficulty: 'Intermediate',
    estimatedMinutes: 25,
    order: 2,
    summary:
      'Prevent silent bugs in scientific pipelines with pytest/jest unit tests, fixtures, edge-case checks, and continuous integration.',
    keywords: [
      'test',
      'testing',
      'unit test',
      'pytest',
      'jest',
      'coverage',
      'ci',
      'assertion',
      'spec',
      'regression',
    ],
    sections: [
      {
        heading: 'Start with Small, Fast Unit Tests',
        content:
          'Scientific bugs rarely crash—they silently skew results. Isolate pure data-processing functions and write deterministic tests using tiny synthetic inputs rather than full datasets.',
        codeSnippet: `# tests/test_metrics.py\nimport pytest\nfrom src.metrics import normalize_scores\n\ndef test_normalize_basic():\n    assert normalize_scores([0, 5, 10]) == [0.0, 0.5, 1.0]\n\ndef test_normalize_empty_raises():\n    with pytest.raises(ValueError):\n        normalize_scores([])`,
      },
      {
        heading: 'Organize Tests & Fixtures Cleanly',
        content:
          'Keep tests in a dedicated tests/ directory mirroring src/. Use framework fixtures (like pytest @pytest.fixture) to share tiny sample DataFrames or temporary directories without side effects.',
        codeSnippet: `project/\n├── src/\n│   └── preprocessing.py\n└── tests/\n    ├── conftest.py\n    └── test_preprocessing.py`,
      },
      {
        heading: 'Automate Tests in CI',
        content:
          'Run your test suite automatically on every pull request with GitHub Actions so regressions are caught before merging into the main branch.',
        codeSnippet: `name: Tests\non: [push, pull_request]\njobs:\n  pytest:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-python@v5\n        with:\n          python-version: "3.11"\n      - run: pip install -r requirements.txt\n      - run: pytest`,
      },
    ],
    quiz: [
      {
        question: 'Why are synthetic mini-datasets preferred for unit tests in research code?',
        options: [
          'They require GPU clusters to run',
          'They run quickly, stay deterministic, and make expected outputs easy to verify',
          'They replace all real experiments',
          'They remove the need for assertions',
        ],
        correctAnswer: 1,
        explanation:
          'Small deterministic inputs let you run tests in milliseconds and verify exact mathematical invariants without relying on external files.',
      },
      {
        question: 'Which directory convention makes automated test discovery simplest?',
        options: [
          'Hiding tests inside node_modules/',
          'Putting test files inside a dedicated tests/ folder with test_* naming',
          'Commenting tests inside README.md',
          'Renaming tests as *.bak files',
        ],
        correctAnswer: 1,
        explanation:
          'Test runners like pytest and jest automatically discover files inside tests/ (or __tests__/) following standard naming conventions.',
      },
      {
        question: 'What is the main benefit of running tests in Continuous Integration (CI)?',
        options: [
          'It catches regressions automatically on every push or pull request',
          'It permanently deletes git history',
          'It guarantees publication acceptance',
          'It eliminates the need for code review',
        ],
        correctAnswer: 0,
        explanation:
          'CI ensures the full test suite executes cleanly in a fresh environment whenever new changes are proposed.',
      },
    ],
  },
  {
    slug: 'git-workflow-and-version-control',
    title: 'Git Workflows & Version Control Hygiene',
    category: 'Git',
    difficulty: 'Beginner',
    estimatedMinutes: 20,
    order: 3,
    summary:
      'Master atomic commits, meaningful messages, feature branches, .gitignore hygiene, and clean repository history.',
    keywords: [
      'git',
      'commit',
      'branch',
      'gitignore',
      'version control',
      'history',
      'tag',
      'release',
      'workflow',
      'merge',
    ],
    sections: [
      {
        heading: 'Write Atomic, Descriptive Commits',
        content:
          'Each commit should capture one logical change with a short imperative summary (e.g., "Add missing-value imputation test"). Avoid giant "misc updates" commits that make bisecting bugs impossible.',
        codeSnippet: `git status\ngit add src/imputation.py tests/test_imputation.py\ngit commit -m "Add median imputation and unit tests"`,
      },
      {
        heading: 'Use Feature Branches Instead of Committing to main',
        content:
          'Develop experiments, bug fixes, and refactors on dedicated branches so main always stays in a working, citable state.',
        codeSnippet: `git checkout -b feat/baseline-model\n# edit and commit changes\ngit push -u origin feat/baseline-model`,
      },
      {
        heading: 'Keep Secrets & Artifacts Out of Git',
        content:
          'Always commit a .gitignore file to exclude virtual environments, .env secret files, large raw datasets, build outputs, and notebook checkpoints.',
        codeSnippet: `# .gitignore\n.env\n.venv/\n__pycache__/\nnode_modules/\ndist/\n.ipynb_checkpoints/\ndata/raw/`,
      },
    ],
    quiz: [
      {
        question: 'Which file should NEVER be committed to a Git repository?',
        options: ['.gitignore', 'README.md', '.env containing real API keys', 'requirements.txt'],
        correctAnswer: 2,
        explanation:
          'Secrets in .env files leak permanently into Git history once committed; commit a placeholder .env.example instead.',
      },
      {
        question: 'Why are feature branches recommended for ongoing research changes?',
        options: [
          'They keep the main branch stable and allow isolated experimentation',
          'They double disk usage intentionally',
          'They prevent collaborators from reading code',
          'They bypass .gitignore rules',
        ],
        correctAnswer: 0,
        explanation:
          'Isolating work on feature branches keeps main clean, reproducible, and ready for code review or release.',
      },
      {
        question: 'Which commit message best follows Git best practices?',
        options: [
          'update',
          'asdfasdf',
          'Fix off-by-one bug in ROC threshold calculation',
          'final_final_v3',
        ],
        correctAnswer: 2,
        explanation:
          'Clear imperative messages describe the exact change and help future contributors understand repository history.',
      },
    ],
  },
  {
    slug: 'collaborative-code-review-workflows',
    title: 'Collaborative Code Review & Issue Tracking',
    category: 'Collaboration',
    difficulty: 'Intermediate',
    estimatedMinutes: 15,
    order: 4,
    summary:
      'Coordinate research teams using pull requests, constructive code reviews, issue templates, and clear contributor workflows.',
    keywords: [
      'collaboration',
      'pull request',
      'pr',
      'code review',
      'issue',
      'contributor',
      'team',
      'review',
      'template',
      'onboarding',
    ],
    sections: [
      {
        heading: 'Effective Pull Requests (PRs)',
        content:
          'Keep pull requests focused and small. Summarize what changed, why it matters, and how reviewers can verify it (commands run, test output, or screenshots).',
        codeSnippet: `## Summary\nRefactor data loader to stream CSV chunks.\n\n## Why\nReduces peak memory usage from 12 GB to <1 GB.\n\n## Verification\n- pytest tests/test_loader.py\n- Verified identical row counts on sample_10k.csv`,
      },
      {
        heading: 'Constructive Peer Review',
        content:
          'Critique the code, not the author. Check correctness, edge cases, reproducibility impacts, and readability—and explicitly call out well-written solutions too.',
        codeSnippet: `Suggestion: Consider guarding against empty input arrays here\nso division by zero raises a clear ValueError.`,
      },
      {
        heading: 'Issue Tracking & Bus Factor',
        content:
          'Use labeled issues (bug, enhancement, reproducibility) to track open work transparently so any team member can pick up tasks and onboard smoothly.',
        codeSnippet: `Labels:\n- bug\n- documentation\n- testing\n- reproducibility\n- good-first-issue`,
      },
    ],
    quiz: [
      {
        question: 'What makes a pull request easiest for teammates to review accurately?',
        options: [
          'Combining 15 unrelated features into one giant diff',
          'Keeping the PR focused with a clear summary and verification steps',
          'Leaving the description completely blank',
          'Disabling all automated checks before opening it',
        ],
        correctAnswer: 1,
        explanation:
          'Small, well-scoped PRs with context and test instructions reduce reviewer fatigue and catch bugs faster.',
      },
      {
        question: 'Why does transparent issue tracking matter for research teams?',
        options: [
          'It replaces all documentation',
          'It lowers bus factor by making decisions, bugs, and tasks visible to everyone',
          'It automatically pins Python packages',
          'It prevents merge conflicts permanently',
        ],
        correctAnswer: 1,
        explanation:
          'Documenting tasks and bugs in shared issues preserves institutional knowledge when team members graduate or rotate.',
      },
      {
        question: 'Which code review comment is most constructive?',
        options: [
          '"This is wrong."',
          '"Rewrite everything."',
          '"Could we pin pandas==2.2.2 in requirements.txt so Docker builds stay reproducible?"',
          '"I hate this style."',
        ],
        correctAnswer: 2,
        explanation:
          'Actionable, respectful feedback explains both the proposed change and the engineering rationale behind it.',
      },
    ],
  },
  {
    slug: 'reproducible-environments-and-docker',
    title: 'Reproducible Environments & Docker',
    category: 'Reproducibility',
    difficulty: 'Intermediate',
    estimatedMinutes: 30,
    order: 5,
    summary:
      'Pin exact dependency versions, avoid leaked secrets, and package research pipelines inside deterministic Docker containers.',
    keywords: [
      'reproducibility',
      'reproducible',
      'docker',
      'dockerfile',
      'requirements',
      'pin',
      'pinned',
      'unpinned',
      'dependency',
      'environment',
      'conda',
      'package.json',
      'env',
      'seed',
    ],
    sections: [
      {
        heading: 'Pin Exact Dependency Versions',
        content:
          'Floating ranges like numpy>=1.20 or unpinned names break silently months later. In Python requirements.txt, pin exact versions with == (and lock files like package-lock.json in Node.js).',
        codeSnippet: `# Good: exact pinned versions\nnumpy==1.26.4\npandas==2.2.2\nscikit-learn==1.4.2\n\n# Avoid: floating or unpinned specs\n# numpy>=1.20\n# pandas`,
      },
      {
        heading: 'Use .env.example for Configuration Without Secrets',
        content:
          'Document required environment variable names using placeholder values in .env.example so users can configure runs locally without risking secret leaks.',
        codeSnippet: `# .env.example\nDATA_DIR=./data/processed\nAPI_KEY=your_api_key_here\nRANDOM_SEED=42`,
      },
      {
        heading: 'Containerize with a Minimal Dockerfile',
        content:
          'A Dockerfile captures the OS, runtime version, system libraries, and dependencies together—eliminating "it works on my machine" failures.',
        codeSnippet: `FROM python:3.11-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY src/ ./src/\nCMD ["python", "src/run_experiment.py"]`,
      },
    ],
    quiz: [
      {
        question: 'Which requirements.txt line guarantees the exact same library version across future installs?',
        options: ['numpy', 'numpy>=1.24', 'numpy<=2.0', 'numpy==1.26.4'],
        correctAnswer: 3,
        explanation:
          'Only exact pinning (==) freezes a specific release; >= and <= allow newer or older incompatible releases.',
      },
      {
        question: 'Why should a Dockerfile specify a tagged base image like python:3.11-slim instead of python:latest?',
        options: [
          'latest cannot install pip packages',
          'A pinned version prevents unexpected breaking changes when the upstream latest tag updates',
          'slim removes Python completely',
          'Docker forbids using latest',
        ],
        correctAnswer: 1,
        explanation:
          'Pinning the base image tag ensures builds remain consistent over time rather than silently jumping major versions.',
      },
      {
        question: 'How should you share required environment variable names safely?',
        options: [
          'Hardcode real tokens in source code',
          'Commit the real .env file',
          'Commit a .env.example file with placeholder values only',
          'Email passwords in plain text',
        ],
        correctAnswer: 2,
        explanation:
          'A .env.example documents every required key without exposing live credentials.',
      },
    ],
  },
  {
    slug: 'jupyter-notebook-best-practices',
    title: 'Jupyter Notebook Reproducibility',
    category: 'Reproducibility',
    difficulty: 'Beginner',
    estimatedMinutes: 20,
    order: 6,
    summary:
      'Eliminate hidden cell state, enforce top-to-bottom execution, set random seeds, and align notebook imports with project manifests.',
    keywords: [
      'notebook',
      'ipynb',
      'jupyter',
      'execution',
      'seed',
      'random',
      'hidden state',
      'manifest',
      'kernel',
    ],
    sections: [
      {
        heading: 'Restart & Run All Before Sharing',
        content:
          'Running cells out of order creates hidden state where deleted variables still live in memory. Always verify notebooks with "Kernel → Restart & Run All" so execution_count runs strictly 1, 2, 3...',
        codeSnippet: `# Good execution order:\n# [1] imports & config\n# [2] load data\n# [3] train & evaluate\n# [4] plot & save figures`,
      },
      {
        heading: 'Fix Random Seeds Explicitly',
        content:
          'Whenever experiments use random sampling, train/test splits, or stochastic training, fix seeds at the top of the notebook so reported metrics can be reproduced.',
        codeSnippet: `import random\nimport numpy as np\n\nSEED = 42\nrandom.seed(SEED)\nnp.random.seed(SEED)`,
      },
      {
        heading: 'Match Imports to Your Dependency Manifest',
        content:
          'Every third-party package imported in a notebook (e.g., seaborn, torch, xgboost) must be listed in requirements.txt or environment.yml, and sensitive keys should come from os.getenv().',
        codeSnippet: `import os\nfrom pathlib import Path\n\ndata_dir = Path(os.getenv("DATA_DIR", "./data"))`,
      },
    ],
    quiz: [
      {
        question: 'What does out-of-order execution_count (e.g. [5], [2], [7]) indicate in a Jupyter notebook?',
        options: [
          'The notebook is fully reproducible',
          'Cells were run interactively out of order and may rely on hidden memory state',
          'The file is corrupted JSON',
          'Random seeds are locked',
        ],
        correctAnswer: 1,
        explanation:
          'Non-sequential execution counts warn that variables may have been overwritten or deleted during editing; Restart & Run All resolves this.',
      },
      {
        question: 'Why should random seeds be fixed at the top of an experimental notebook?',
        options: [
          'To make stochastic splits and training reproducible across runs',
          'To disable CPU caching',
          'To reduce notebook file size',
          'To skip unit tests',
        ],
        correctAnswer: 0,
        explanation:
          'Fixing seeds ensures other researchers obtain consistent splits, initializations, and comparable evaluation metrics.',
      },
      {
        question: 'Where should third-party packages imported inside a notebook be declared?',
        options: [
          'Only inside a markdown cell comment',
          'In the project dependency manifest (e.g. requirements.txt or environment.yml)',
          'Inside .gitignore',
          'Nowhere—Python installs them automatically',
        ],
        correctAnswer: 1,
        explanation:
          'Declaring every imported library in your manifest enables automated environment reconstruction.',
      },
    ],
  },
];

export default learningModules;
