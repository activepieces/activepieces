import { Link } from 'react-router-dom';

export function FlowLink({ projectId, flowId, flowName }: FlowLinkProps) {
  return (
    <Link
      className="hover:underline"
      to={`/projects/${projectId}/flows/${flowId}`}
      target="_blank"
      onClick={(event) => event.stopPropagation()}
    >
      {flowName}
    </Link>
  );
}

type FlowLinkProps = {
  projectId: string;
  flowId: string;
  flowName: string;
};
