import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { Board, BoardRole, IBoard } from '../models/Board.js';
import { Card } from '../models/Card.js';
import { List } from '../models/List.js';
import { User } from '../models/User.js';
import {
    emitBoardDeleted,
    emitBoardMemberRemoved,
    emitBoardUpdated,
} from '../socket.js';
import mongoose from 'mongoose';

const VALID_BOARD_ROLES = new Set<BoardRole>(['owner', 'editor', 'viewer']);

function getParamString(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
}

function isBoardOwner(board: IBoard, userId: string): boolean {
    if (board.ownerId.toString() === userId) {
        return true;
    }
    return board.members.some(
        (member) => member.userId.toString() === userId && member.role === 'owner'
    );
}

function sanitizeGitHubMetadata(rawGithub: IBoard['github'] | undefined) {
    if (!rawGithub) {
        return undefined;
    }
    const { githubToken, ...safeGithub } = rawGithub;
    const fullName =
        typeof safeGithub.repoFullName === 'string' && safeGithub.repoFullName.trim()
            ? safeGithub.repoFullName.trim()
            : null;
    const [repoOwner = null, repoName = null] = fullName ? fullName.split('/') : [];

    return {
        ...safeGithub,
        repoOwner,
        repoName,
        connectedAt: safeGithub.connectedAt ?? null,
        hasToken: Boolean(githubToken),
    };
}

export async function formatBoardsWithMembers(boards: IBoard[]) {
    if (boards.length === 0) {
        return [];
    }

    const userIdSet = new Set<string>();
    for (const board of boards) {
        userIdSet.add(board.ownerId.toString());
        for (const member of board.members) {
            userIdSet.add(member.userId.toString());
        }
    }

    const userObjectIds = Array.from(userIdSet)
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id));

    const users =
        userObjectIds.length > 0
            ? await User.find({ _id: { $in: userObjectIds } })
                  .select('_id username email')
                  .lean()
            : [];

    const userMap = new Map(
        users.map((u) => [
            u._id.toString(),
            {
                id: u._id.toString(),
                _id: u._id.toString(),
                username: u.username,
                email: u.email,
            },
        ])
    );

    return boards.map((board) => {
        const plain = board.toObject();
        const safeGithub = sanitizeGitHubMetadata(plain.github);
        return {
            ...plain,
            ...(safeGithub !== undefined ? { github: safeGithub } : {}),
            members: board.members.map((member) => {
                const memberId = member.userId.toString();
                return {
                    userId: memberId,
                    role: member.role,
                    user: userMap.get(memberId) ?? null,
                };
            }),
        };
    });
}

export async function formatBoardWithMembers(board: IBoard) {
    const [formatted] = await formatBoardsWithMembers([board]);
    if (formatted) {
        return formatted;
    }
    const plain = board.toObject();
    const safeGithub = sanitizeGitHubMetadata(plain.github);
    return {
        ...plain,
        ...(safeGithub !== undefined ? { github: safeGithub } : {}),
    };
}

export async function createBoard(req : AuthenticatedRequest , res : Response){
    try {
        
        if(!req.userId){
            return res.status(401).json({
                error : 'Please Login or SignUp',
            })
        }

        const rawTitle = req.body?.title;
        const rawDescription = req.body?.description;

        if( typeof rawTitle !== "string" || !rawTitle.trim() ){
            return res.status(400).json({
                error : 'Please enter title correctly',
            })
        };

        if( rawDescription !== undefined && typeof rawDescription !== 'string' ){
            return res.status(400).json({
                error : 'Please enter description correctly',
            })
        };

        const title = rawTitle.trim();
        const description = 
            typeof rawDescription === 'string' ? rawDescription.trim() : undefined;

        const board = await Board.create({
            title,
            ...(description !== undefined ? { description } : {}),
            ownerId : req.userId,
            members : [
                {
                    userId: req.userId,
                    role : 'owner'
                }
            ]
        })

        return res.status(201).json({
            message : 'Board created successfully',
            board: await formatBoardWithMembers(board),
        });
    } catch (error) {
        console.error('Create board error:', error);
        return res.status(500).json({
                error: 'Internal server error',
        });
    }
}

export async function getMyBoards( req : AuthenticatedRequest , res : Response ){

    try {
    
    if(!req.userId){
        return res.status(401).json({
            error : 'Please Login or SignUp',
        })
    }

    const boards = await Board.find({
        $or : [
            { ownerId : req.userId },
            { 'members.userId' : req.userId }
        ]
    }).sort({ updatedAt : -1 });

    return res.status(200).json({
       boards: await formatBoardsWithMembers(boards)
    });
    } catch (error) {
        console.error('Get my boards error:', error);
        return res.status(500).json({
            error: 'Internal server error',
        });
    }
}

export async function getBoardById( req : AuthenticatedRequest , res : Response ){

    try {
    
    if(!req.userId){
        return res.status(401).json({
            error : 'Please Login or SignUp',
        })
    };

    const rawBoardId = req.params.boardId;
    const boardId = Array.isArray(rawBoardId) ? rawBoardId[0] : rawBoardId;

    if (typeof boardId !== 'string' || !boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
      return res.status(400).json({
        error: 'Invalid board ID',
      });
    }  

    const board = await Board.findById(boardId);
    if(!board){
        return res.status(404).json({
        error: 'Board not found',
      });
    }

    const isOwner = board.ownerId.toString() === req.userId;
    const isMember = board.members.some(
        (member) => member.userId.toString() === req.userId
    )

    if(!isOwner && !isMember){
        return res.status(403).json({
        error: 'You do not have access to this board',
      });
    }

    return res.status(200).json({
        board: await formatBoardWithMembers(board),
    });

    } catch (error) {
        console.error('Get board by ID error:', error);
        return res.status(500).json({
            error: 'Internal server error',
        });
    }
}

export async function updateBoard( req : AuthenticatedRequest , res : Response ){

    try{

        if(!req.userId){
            return res.status(401).json({
                error: 'Please Login or SignUp',
            });
        };

        const rawBoardId = req.params.boardId;
        const boardId = Array.isArray(rawBoardId) ? rawBoardId[0] : rawBoardId;
        
        if (typeof boardId !== 'string' || !boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
            return res.status(400).json({
                error: 'Invalid board ID',
            });
        }

        const board = await Board.findById(boardId);
        if(!board){
            return res.status(404).json({
                error: 'Board not found',
            }); 
        };

        if(!isBoardOwner(board, req.userId)){
            return res.status(403).json({
                error: 'Only board owners can update board settings',
            });
        };

        const rawTitle = req.body?.title;
        const rawDescription = req.body?.description;

    if (rawTitle !== undefined && (typeof rawTitle !== 'string' || !rawTitle.trim())) {
      return res.status(400).json({
        error: 'Please enter title correctly',
      });
    }

    if (rawDescription !== undefined && typeof rawDescription !== 'string') {
      return res.status(400).json({
        error: 'Please enter description correctly',
      });
    }

    if (rawTitle === undefined && rawDescription === undefined) {
      return res.status(400).json({
        error: 'Provide at least title or description to update',
      });
    }
    
    if (typeof rawTitle === 'string') {
      board.title = rawTitle.trim();
    }

    if (typeof rawDescription === 'string') {
      board.description = rawDescription.trim();
    }

    await board.save();
    const formattedBoard = await formatBoardWithMembers(board);
    emitBoardUpdated(board._id.toString(), formattedBoard);

    return res.status(200).json({
        message : 'Board updated successfully',
        board: formattedBoard,
    });
    } catch (error){
    console.error('Update board error:', error);
    return res.status(500).json({
      error: 'Internal server error',
    });
    }
}

export async function deleteBoard( req : AuthenticatedRequest , res : Response ){

    try {

        if(!req.userId){
            return res.status(401).json({
                error: 'Please Login or SignUp',
            })
        }

        const rawBoardId = req.params.boardId;
        const boardId = Array.isArray(rawBoardId) ? rawBoardId[0] : rawBoardId;

        if (typeof boardId !== 'string' || !boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
            return res.status(400).json({
                error: 'Invalid board ID',
            });
        }

        const board = await Board.findById( boardId );
        if(!board){
            return res.status(404).json({
                error: 'Board not found',
            });
        }

        if(!isBoardOwner(board, req.userId)){
            return res.status(403).json({
                error : 'Only the board owner can delete this board'
            })
        }

        await Card.deleteMany({ boardId: board._id });
        await List.deleteMany({ boardId: board._id });
        await board.deleteOne();
        emitBoardDeleted(board._id.toString());

        return res.status(200).json({
            message : 'Board deleted successfully',
            boardId : board._id,
        })
    } catch (error) {
        console.error('Delete board error:' , error);
        return res.status(500).json({
            error : 'Internal server error',
        })
    }
}

export async function addBoardMember(req: AuthenticatedRequest, res: Response) {
    try {
        if (!req.userId) {
            return res.status(401).json({
                error: 'Please Login or SignUp',
            });
        }

        const boardId = getParamString(req.params.boardId);
        if (!boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
            return res.status(400).json({
                error: 'Invalid board ID',
            });
        }

        const board = await Board.findById(boardId);
        if (!board) {
            return res.status(404).json({
                error: 'Board not found',
            });
        }

        if (!isBoardOwner(board, req.userId)) {
            return res.status(403).json({
                error: 'Only board owners can manage board members',
            });
        }

        const rawIdentifier =
            req.body?.identifier ?? req.body?.email ?? req.body?.username;
        if (typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
            return res.status(400).json({
                error: 'Please provide a member email or username',
            });
        }

        const rawRole = req.body?.role ?? 'editor';
        if (typeof rawRole !== 'string' || !VALID_BOARD_ROLES.has(rawRole as BoardRole)) {
            return res.status(400).json({
                error: 'Role must be owner, editor, or viewer',
            });
        }

        const lookup = rawIdentifier.trim();
        const targetUser = await User.findOne({
            $or: [{ email: lookup.toLowerCase() }, { username: lookup }],
        })
            .select('_id username email')
            .lean();

        if (!targetUser) {
            return res.status(404).json({
                error: 'No user found with that email or username',
            });
        }

        const targetUserId = targetUser._id.toString();
        const alreadyMember =
            board.ownerId.toString() === targetUserId ||
            board.members.some((m) => m.userId.toString() === targetUserId);

        if (alreadyMember) {
            return res.status(409).json({
                error: 'User is already a member of this board',
            });
        }

        board.members.push({
            userId: targetUser._id,
            role: rawRole as BoardRole,
        });
        await board.save();

        const formattedBoard = await formatBoardWithMembers(board);
        emitBoardUpdated(board._id.toString(), formattedBoard);

        return res.status(201).json({
            message: 'Member added successfully',
            board: formattedBoard,
        });
    } catch (error) {
        console.error('Add board member error:', error);
        return res.status(500).json({
            error: 'Internal server error',
        });
    }
}

export async function updateBoardMemberRole(req: AuthenticatedRequest, res: Response) {
    try {
        if (!req.userId) {
            return res.status(401).json({
                error: 'Please Login or SignUp',
            });
        }

        const boardId = getParamString(req.params.boardId);
        const memberUserId = getParamString(req.params.memberUserId);

        if (!boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
            return res.status(400).json({
                error: 'Invalid board ID',
            });
        }

        if (!memberUserId || !mongoose.Types.ObjectId.isValid(memberUserId)) {
            return res.status(400).json({
                error: 'Invalid member user ID',
            });
        }

        const rawRole = req.body?.role;
        if (typeof rawRole !== 'string' || !VALID_BOARD_ROLES.has(rawRole as BoardRole)) {
            return res.status(400).json({
                error: 'Role must be owner, editor, or viewer',
            });
        }

        const board = await Board.findById(boardId);
        if (!board) {
            return res.status(404).json({
                error: 'Board not found',
            });
        }

        if (!isBoardOwner(board, req.userId)) {
            return res.status(403).json({
                error: 'Only board owners can update member roles',
            });
        }

        if (board.ownerId.toString() === memberUserId && rawRole !== 'owner') {
            return res.status(400).json({
                error: 'Cannot change the primary board owner role',
            });
        }

        const member = board.members.find((m) => m.userId.toString() === memberUserId);
        if (!member) {
            return res.status(404).json({
                error: 'Member not found on this board',
            });
        }

        const ownerCount = board.members.filter((m) => m.role === 'owner').length;
        if (member.role === 'owner' && rawRole !== 'owner' && ownerCount <= 1) {
            return res.status(400).json({
                error: 'Cannot demote the last remaining board owner',
            });
        }

        member.role = rawRole as BoardRole;
        await board.save();

        const formattedBoard = await formatBoardWithMembers(board);
        emitBoardUpdated(board._id.toString(), formattedBoard);

        return res.status(200).json({
            message: 'Member role updated successfully',
            board: formattedBoard,
        });
    } catch (error) {
        console.error('Update board member role error:', error);
        return res.status(500).json({
            error: 'Internal server error',
        });
    }
}

export async function removeBoardMember(req: AuthenticatedRequest, res: Response) {
    try {
        if (!req.userId) {
            return res.status(401).json({
                error: 'Please Login or SignUp',
            });
        }

        const boardId = getParamString(req.params.boardId);
        const memberUserId = getParamString(req.params.memberUserId);

        if (!boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
            return res.status(400).json({
                error: 'Invalid board ID',
            });
        }

        if (!memberUserId || !mongoose.Types.ObjectId.isValid(memberUserId)) {
            return res.status(400).json({
                error: 'Invalid member user ID',
            });
        }

        const board = await Board.findById(boardId);
        if (!board) {
            return res.status(404).json({
                error: 'Board not found',
            });
        }

        if (!isBoardOwner(board, req.userId)) {
            return res.status(403).json({
                error: 'Only board owners can remove members',
            });
        }

        if (board.ownerId.toString() === memberUserId) {
            return res.status(400).json({
                error: 'Cannot remove the primary board owner',
            });
        }

        const existingIndex = board.members.findIndex(
            (m) => m.userId.toString() === memberUserId
        );
        if (existingIndex === -1) {
            return res.status(404).json({
                error: 'Member not found on this board',
            });
        }

        const existingMember = board.members[existingIndex];
        const ownerCount = board.members.filter((m) => m.role === 'owner').length;
        if (existingMember?.role === 'owner' && ownerCount <= 1) {
            return res.status(400).json({
                error: 'Cannot remove the last remaining board owner',
            });
        }

        board.members.splice(existingIndex, 1);
        await board.save();

        const formattedBoard = await formatBoardWithMembers(board);
        emitBoardMemberRemoved(board._id.toString(), memberUserId);
        emitBoardUpdated(board._id.toString(), formattedBoard);

        return res.status(200).json({
            message: 'Member removed successfully',
            board: formattedBoard,
        });
    } catch (error) {
        console.error('Remove board member error:', error);
        return res.status(500).json({
            error: 'Internal server error',
        });
    }
}
