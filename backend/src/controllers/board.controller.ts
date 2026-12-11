import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { Board } from '../models/Board.js';
import mongoose from 'mongoose';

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
            board,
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
       boards 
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
        board,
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

        const isOwner = board.ownerId.toString() === req.userId;
        const member = board.members.find((m) => m.userId.toString() === req.userId);
        const canEdit = isOwner || member?.role === 'owner' || member?.role === 'editor';

        if(!canEdit){
            return res.status(403).json({
                error: 'You do not have permission to update this board',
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

    return res.status(200).json({
        message : 'Board updated successfully',
        board,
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

        const isOwner = board.ownerId.toString() === req.userId ;

        if(!isOwner){
            return res.status(403).json({
                error : 'Only the board owner can delete this board'
            })
        }

        await board.deleteOne();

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
