import mongoose , { Schema , models , model , Document , Types } from 'mongoose';

export interface IList extends Document {
    boardId : Types.ObjectId;
    title : string;
    position : number;
    wipLimit ?: number | null;
}

const listSchema = new Schema<IList>(
     {
        boardId : {
            type : Schema.Types.ObjectId,
            ref : 'Board',
            required : true
        },
        title : {
            type : String,
            required : true,
            trim : true,
        },
        position : {
            type : Number,
            required : true,
        },
        wipLimit : {
            type : Number,
            min : 1,
            default : null
        }
    },
    {
        timestamps : true
    }
)

listSchema.index({ boardId: 1, position: 1 });

export const List : mongoose.Model<IList> = 
        ( models.List as  mongoose.Model<IList> ) ||
        model<IList>('List', listSchema);
