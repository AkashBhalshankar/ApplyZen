/** Display names of skills the matcher recognises in job descriptions. Extend freely. */
export const SKILLS: string[] = [
  // languages
  'Python', 'Java', 'JavaScript', 'TypeScript', 'SQL', 'Scala', 'Rust', 'C++', 'C#', 'Golang', 'Kotlin', 'Swift', 'PHP', 'Ruby', 'Bash', 'MATLAB',
  // ML / AI
  'Machine Learning', 'Deep Learning', 'Natural Language Processing', 'Computer Vision', 'Large Language Models', 'Generative AI',
  'Retrieval Augmented Generation', 'Prompt Engineering', 'Fine-tuning', 'Reinforcement Learning', 'Transformers', 'Embeddings',
  'Vector Databases', 'Agentic AI', 'AI Agents', 'MLOps', 'LLMOps', 'Recommendation Systems', 'Time Series', 'Statistics',
  'A/B Testing', 'Feature Engineering', 'Model Deployment', 'Model Evaluation', 'Data Science', 'Predictive Modeling', 'Speech Recognition',
  'PyTorch', 'TensorFlow', 'Keras', 'scikit-learn', 'XGBoost', 'Hugging Face', 'LangChain', 'LangGraph', 'LlamaIndex', 'OpenAI API',
  'Pandas', 'NumPy', 'SciPy', 'OpenCV', 'spaCy', 'NLTK', 'ONNX', 'CUDA', 'MLflow', 'Weights & Biases', 'Pinecone', 'FAISS', 'ChromaDB',
  // data
  'Data Engineering', 'Data Analysis', 'Data Modeling', 'Data Warehousing', 'ETL', 'Data Pipelines', 'Spark', 'PySpark', 'Hadoop', 'Kafka',
  'Airflow', 'dbt', 'Snowflake', 'Databricks', 'BigQuery', 'Redshift', 'Power BI', 'Tableau', 'Looker', 'Excel', 'Streamlit',
  // backend / web
  'REST APIs', 'GraphQL', 'gRPC', 'Microservices', 'FastAPI', 'Flask', 'Django', 'Spring Boot', 'Node.js', 'Express', 'React', 'Next.js',
  'Angular', 'Vue', 'HTML', 'CSS', 'Tailwind CSS', 'System Design', 'Distributed Systems', 'Object-Oriented Programming', 'Data Structures',
  'Algorithms', 'Unit Testing', 'Test Automation', 'Agile', 'Scrum',
  // databases
  'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Elasticsearch', 'Cassandra', 'DynamoDB', 'NoSQL', 'SQLite', 'Neo4j',
  // cloud / devops
  'AWS', 'Azure', 'Google Cloud', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Jenkins', 'GitHub Actions', 'Git', 'Linux', 'Ansible',
  'Prometheus', 'Grafana', 'Serverless', 'Lambda', 'SageMaker', 'Vertex AI', 'Azure ML',
  // misc
  'Communication', 'Stakeholder Management', 'Technical Writing', 'Leadership', 'Mentoring', 'Problem Solving', 'Cross-functional Collaboration',
];

/** canonical (lowercase) -> other surface forms seen in the wild */
export const ALIASES: Record<string, string[]> = {
  javascript: ['js', 'ecmascript'],
  typescript: ['ts'],
  golang: ['go lang'],
  'machine learning': ['ml'],
  'deep learning': ['dl'],
  'natural language processing': ['nlp'],
  'computer vision': ['cv'],
  'large language models': ['llm', 'llms', 'large language model'],
  'generative ai': ['genai', 'gen ai', 'generative artificial intelligence', 'gen-ai'],
  'retrieval augmented generation': ['rag', 'retrieval-augmented generation'],
  'prompt engineering': ['prompt design'],
  'fine-tuning': ['fine tuning', 'finetuning', 'lora', 'qlora', 'peft'],
  'reinforcement learning': ['rl', 'rlhf'],
  'vector databases': ['vector database', 'vector db', 'vector store', 'vector stores'],
  'ai agents': ['ai agent', 'llm agents', 'autonomous agents'],
  'agentic ai': ['agentic', 'agentic workflows'],
  mlops: ['ml ops', 'ml operations'],
  'scikit-learn': ['sklearn', 'scikit learn'],
  'hugging face': ['huggingface', 'hf transformers'],
  tensorflow: ['tf'],
  pytorch: ['torch'],
  postgresql: ['postgres'],
  'node.js': ['nodejs', 'node js'],
  react: ['reactjs', 'react.js'],
  'next.js': ['nextjs'],
  vue: ['vuejs', 'vue.js'],
  'rest apis': ['rest api', 'restful', 'restful api', 'restful apis'],
  'ci/cd': ['ci cd', 'cicd', 'continuous integration', 'continuous delivery', 'continuous deployment'],
  aws: ['amazon web services'],
  'google cloud': ['gcp', 'google cloud platform'],
  azure: ['microsoft azure'],
  kubernetes: ['k8s'],
  'data structures': ['data structure'],
  algorithms: ['algorithm', 'dsa'],
  'object-oriented programming': ['oop', 'object oriented', 'object-oriented'],
  'a/b testing': ['ab testing', 'a/b tests', 'experimentation'],
  'data pipelines': ['data pipeline'],
  etl: ['elt', 'etl/elt'],
  'power bi': ['powerbi'],
  'weights & biases': ['wandb', 'weights and biases'],
  'openai api': ['openai', 'gpt-4', 'chatgpt api'],
  'time series': ['time-series', 'forecasting'],
  'recommendation systems': ['recommender systems', 'recommendation engines', 'recommender'],
  'unit testing': ['unit tests', 'pytest', 'junit'],
  'test automation': ['automated testing', 'selenium'],
  'distributed systems': ['distributed computing'],
  microservices: ['microservice'],
  'cross-functional collaboration': ['cross-functional', 'cross functional'],
  'problem solving': ['problem-solving'],
  'stakeholder management': ['stakeholders'],
  'data analysis': ['data analytics'],
  'data science': ['data scientist'],
  'tailwind css': ['tailwind'],
};

/** Groups for the "Technical Skills" block of the resume. Anything unlisted goes under "Other". */
export const SKILL_GROUPS: Array<[string, string[]]> = [
  ['Languages', ['python', 'java', 'javascript', 'typescript', 'sql', 'scala', 'rust', 'c++', 'c#', 'golang', 'kotlin', 'swift', 'php', 'ruby', 'bash', 'matlab', 'html', 'css', 'html/css']],
  ['AI & ML', ['machine learning', 'deep learning', 'natural language processing', 'computer vision', 'large language models', 'llm', 'generative ai', 'retrieval augmented generation', 'rag', 'prompt engineering', 'fine-tuning', 'reinforcement learning', 'transformers', 'embeddings', 'vector databases', 'agentic ai', 'ai agents', 'mlops', 'llmops', 'recommendation systems', 'time series', 'statistics', 'feature engineering', 'model deployment', 'model evaluation', 'data science', 'predictive modeling', 'speech recognition', 'mcp server', 'azure openai', 'azure ai foundry', 'openai api']],
  ['Frameworks & Libraries', ['pytorch', 'tensorflow', 'keras', 'scikit-learn', 'xgboost', 'hugging face', 'langchain', 'langgraph', 'llamaindex', 'pandas', 'numpy', 'scipy', 'opencv', 'spacy', 'nltk', 'onnx', 'fastapi', 'flask', 'django', 'spring boot', 'node.js', 'express', 'react', 'next.js', 'angular', 'vue', 'tailwind css', 'streamlit', 'pydantic', 'faiss', 'chromadb', 'pinecone', 'selenium']],
  ['Databases', ['postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'cassandra', 'dynamodb', 'nosql', 'sqlite', 'neo4j', 'snowflake', 'bigquery', 'redshift']],
  ['Cloud & DevOps', ['aws', 'azure', 'google cloud', 'docker', 'kubernetes', 'terraform', 'ci/cd', 'jenkins', 'github actions', 'linux', 'ansible', 'prometheus', 'grafana', 'serverless', 'lambda', 'sagemaker', 'vertex ai', 'azure ml', 'azure blob storage', 'azure container apps', 'cloudflare workers', 'durable objects', 'cloud', 'microsoft entra id', 'microsoft graph']],
  ['Tools & Practices', ['git', 'github copilot', 'mlflow', 'weights & biases', 'airflow', 'dbt', 'spark', 'pyspark', 'hadoop', 'kafka', 'databricks', 'power bi', 'tableau', 'looker', 'excel', 'informatica', 'agile', 'scrum', 'agile/scrum', 'rest apis', 'graphql', 'grpc', 'microservices', 'system design', 'websockets', 'webrtc', 'unit testing', 'test automation', 'etl', 'data pipelines']],
];
