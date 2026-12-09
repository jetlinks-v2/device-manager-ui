import type { TreeNode } from '../utils';

interface OperatorItem extends TreeNode {
  id: string;
  name: string;
  key: string;
  description: string;
  code: string;
  children: OperatorItem[];
}
