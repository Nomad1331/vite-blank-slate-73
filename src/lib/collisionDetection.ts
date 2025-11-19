import { Node } from "@xyflow/react";

interface Position {
  x: number;
  y: number;
}

/**
 * Calculate distance between two positions
 */
function distance(pos1: Position, pos2: Position): number {
  const dx = pos1.x - pos2.x;
  const dy = pos1.y - pos2.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Check if two nodes are colliding based on minimum distance
 */
function areNodesColliding(
  node1: Node,
  node2: Node,
  minDistance: number
): boolean {
  return distance(node1.position, node2.position) < minDistance;
}

/**
 * Resolve collision between two nodes by pushing them apart
 */
function resolveCollision(
  node1: Node,
  node2: Node,
  minDistance: number
): { pos1: Position; pos2: Position } {
  const dx = node2.position.x - node1.position.x;
  const dy = node2.position.y - node1.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist === 0) {
    // If nodes are at exact same position, push them apart randomly
    const angle = Math.random() * 2 * Math.PI;
    return {
      pos1: node1.position,
      pos2: {
        x: node1.position.x + minDistance * Math.cos(angle),
        y: node1.position.y + minDistance * Math.sin(angle),
      },
    };
  }

  // Calculate how much to push apart
  const overlap = minDistance - dist;
  const pushDistance = overlap / 2;

  // Normalize direction vector
  const nx = dx / dist;
  const ny = dy / dist;

  return {
    pos1: {
      x: node1.position.x - nx * pushDistance,
      y: node1.position.y - ny * pushDistance,
    },
    pos2: {
      x: node2.position.x + nx * pushDistance,
      y: node2.position.y + ny * pushDistance,
    },
  };
}

/**
 * Apply collision detection and resolution to a list of nodes
 * Uses iterative approach to resolve all collisions
 */
export function resolveNodeCollisions(
  nodes: Node[],
  minDistance: number = 250,
  maxIterations: number = 10
): Node[] {
  const result = nodes.map(node => ({ ...node }));
  
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let hasCollision = false;

    // Check all pairs of nodes
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        if (areNodesColliding(result[i], result[j], minDistance)) {
          hasCollision = true;
          const { pos1, pos2 } = resolveCollision(
            result[i],
            result[j],
            minDistance
          );
          result[i].position = pos1;
          result[j].position = pos2;
        }
      }
    }

    // If no collisions found, we're done
    if (!hasCollision) {
      break;
    }
  }

  return result;
}

/**
 * Get minimum distance for different node type pairs
 */
export function getMinDistance(node1Type: string, node2Type: string): number {
  // Theory to theory: larger spacing
  if (node1Type === "theory" && node2Type === "theory") {
    return 300;
  }
  // Claim to claim: medium spacing
  if (node1Type === "claim" && node2Type === "claim") {
    return 180;
  }
  // Theory to claim: smaller spacing (they're meant to be connected)
  return 200;
}

/**
 * Apply smart collision resolution with different distances for different node types
 */
export function resolveNodeCollisionsSmartly(
  nodes: Node[],
  maxIterations: number = 10
): Node[] {
  const result = nodes.map(node => ({ ...node }));
  
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let hasCollision = false;

    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const minDist = getMinDistance(result[i].type || "", result[j].type || "");
        
        if (areNodesColliding(result[i], result[j], minDist)) {
          hasCollision = true;
          const { pos1, pos2 } = resolveCollision(result[i], result[j], minDist);
          result[i].position = pos1;
          result[j].position = pos2;
        }
      }
    }

    if (!hasCollision) {
      break;
    }
  }

  return result;
}
